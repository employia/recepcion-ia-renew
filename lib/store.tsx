"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import type { Session as SupabaseSession } from "@supabase/supabase-js"
import { authErrorMessage, supabase, supabaseConfigured } from "./supabase"
import type { EmployeeId, ModuleId, ModuleSection } from "./types"

// --- Browser history -------------------------------------------------------
// The app is a single page, so the browser (and the Android/iOS back gesture)
// has nothing to go back to inside it: "Back" used to leave the app entirely.
// Opening a view (dashboard or employee profile) from the office pushes one
// history entry; changing views replaces it. So one "Back" always lands on the
// office, and "Forward" reopens it.
const HISTORY_KEY = "renewView"

interface ViewState {
  module: ModuleId | null
  employee: EmployeeId | null
}

const EMPTY_VIEW: ViewState = { module: null, employee: null }

/** The panel recorded in the current history entry, or null on the office entry. */
function readPanelEntry(): ViewState | null {
  const s = window.history.state as Record<string, unknown> | null
  const v = s?.[HISTORY_KEY] as ViewState | undefined
  return v ?? null
}

interface Session {
  id: string
  email: string
  name: string
}

interface AppState {
  // auth (Supabase)
  session: Session | null
  /** True until the stored session (if any) has been restored on load. */
  authLoading: boolean
  /** Returns an error message in Spanish, or null on success. */
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  // active module panel (null = office view, no panel)
  activeModule: ModuleId | null
  /** Opens a dashboard, optionally asking it to scroll to one of its sections. */
  openModule: (m: ModuleId, section?: ModuleSection) => void
  /** Section the open dashboard should scroll to, until it has done so. */
  moduleSection: ModuleSection | null
  clearModuleSection: () => void
  closeModule: () => void
  // employee presentation panel (opened by clicking a 3D employee)
  activeEmployee: EmployeeId | null
  /** Screen point (px) of the avatar the profile grows from, when known. */
  employeeOrigin: { x: number; y: number } | null
  /** Opens an employee's profile and closes any open dashboard: only one panel at a time. */
  openEmployee: (id: EmployeeId, origin?: { x: number; y: number }) => void
  closeEmployee: () => void
}

const AppContext = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [activeModule, setActiveModule] = useState<ModuleId | null>(null)
  const [activeEmployee, setActiveEmployee] = useState<EmployeeId | null>(null)
  const [moduleSection, setModuleSection] = useState<ModuleSection | null>(null)
  const [employeeOrigin, setEmployeeOrigin] = useState<{ x: number; y: number } | null>(null)
  // Mirror of the current view for callbacks that must not re-create on every change.
  const viewRef = useRef<ViewState>(EMPTY_VIEW)

  const toSession = useCallback((s: SupabaseSession | null): Session | null => {
    if (!s?.user) return null
    const email = s.user.email ?? ""
    const meta = s.user.user_metadata as { full_name?: string } | undefined
    const fallback = email.split("@")[0].replace(/[._]/g, " ")
    const name = (meta?.full_name || fallback).trim()
    return { id: s.user.id, email, name: name.charAt(0).toUpperCase() + name.slice(1) }
  }, [])

  // Restore the stored session on load and follow sign-in / sign-out / token
  // refresh (including from another tab).
  useEffect(() => {
    let active = true
    // Limpieza de la antigua sesión sin conexión (ya no existe).
    try {
      window.localStorage.removeItem("renew-offline-session:v1")
    } catch {
      // Almacenamiento no disponible: nada que borrar.
    }
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(toSession(data.session))
      setAuthLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(toSession(next))
      setAuthLoading(false)
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [toSession])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabaseConfigured)
      return "Este despliegue no tiene configurada la conexión con Supabase. Avise al administrador."
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? authErrorMessage(error) : null
  }, [])

  // Popstate handlers read the session through a ref so they never reopen a
  // panel behind the login screen.
  const sessionRef = useRef<Session | null>(null)
  useEffect(() => {
    sessionRef.current = session
  }, [session])

  // True between calling history.back() and receiving its popstate, so a
  // double close (e.g. "Oficina" closes module + employee, or a double tap)
  // never goes back twice and leaves the app.
  const backPending = useRef(false)

  const show = useCallback((view: ViewState) => {
    viewRef.current = view
    setActiveModule(view.module)
    setActiveEmployee(view.employee)
  }, [])

  // Only one panel is ever open: a dashboard or an employee profile, never
  // both, so the office is framed for one side at a time. From the office a view
  // adds one history entry; from another view it replaces the current one.
  const goTo = useCallback(
    (view: ViewState) => {
      const entry = { ...(window.history.state ?? {}), [HISTORY_KEY]: view }
      if (readPanelEntry()) window.history.replaceState(entry, "")
      else window.history.pushState(entry, "")
      backPending.current = false
      show(view)
    },
    [show],
  )

  const closePanels = useCallback(() => {
    if (backPending.current) return
    if (readPanelEntry()) {
      backPending.current = true
      window.history.back() // popstate (below) updates the view
    } else {
      show(EMPTY_VIEW)
    }
  }, [show])

  useEffect(() => {
    function onPopState() {
      backPending.current = false
      const view = readPanelEntry()
      show(view && sessionRef.current ? view : EMPTY_VIEW)
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [show])

  const signOut = useCallback(async () => {
    // Step off the panel's history entry so the next login starts clean.
    if (readPanelEntry() && !backPending.current) {
      backPending.current = true
      window.history.back()
    }
    show(EMPTY_VIEW)
    await supabase.auth.signOut()
    setSession(null)
  }, [show])

  // Opening either panel replaces the other one.
  const openModule = useCallback(
    (m: ModuleId, section?: ModuleSection) => {
      setModuleSection(section ?? null)
      if (m === "office") closePanels()
      else goTo({ module: m, employee: null })
    },
    [goTo, closePanels],
  )
  const clearModuleSection = useCallback(() => setModuleSection(null), [])

  const openEmployee = useCallback(
    (id: EmployeeId, origin?: { x: number; y: number }) => {
      setEmployeeOrigin(origin ?? null)
      goTo({ module: null, employee: id })
    },
    [goTo],
  )

  // With a single panel open, closing it steps back to the office.
  const closeModule = useCallback(() => closePanels(), [closePanels])
  const closeEmployee = useCallback(() => closePanels(), [closePanels])

  const value = useMemo<AppState>(
    () => ({
      session,
      authLoading,
      signIn,
      signOut,
      activeModule,
      openModule,
      moduleSection,
      clearModuleSection,
      closeModule,
      activeEmployee,
      employeeOrigin,
      openEmployee,
      closeEmployee,
    }),
    [
      session,
      authLoading,
      signIn,
      signOut,
      activeModule,
      openModule,
      moduleSection,
      clearModuleSection,
      closeModule,
      activeEmployee,
      employeeOrigin,
      openEmployee,
      closeEmployee,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error("useApp must be used within AppProvider")
  return ctx
}

// --- Hover state, scoped to the 3D office --------------------------------
// Split out from AppState on purpose: hoveredEmployee changes on every
// pointer-over/out while the mouse crosses an avatar (high frequency). It
// used to live in the same context as session/branch/activeModule, which
// meant every hover re-rendered 7+ unrelated components across the app
// shell (sidebar, branch selector, module panel, account, login...). Only
// EmployeeZone actually reads it, so it gets its own tiny provider mounted
// around just the office subtree — hover now only re-renders the office.
interface HoverState {
  hoveredEmployee: string | null
  setHoveredEmployee: (id: string | null) => void
}

const HoverContext = createContext<HoverState | null>(null)

export function HoverProvider({ children }: { children: ReactNode }) {
  const [hoveredEmployee, setHoveredEmployee] = useState<string | null>(null)
  const value = useMemo(() => ({ hoveredEmployee, setHoveredEmployee }), [hoveredEmployee])
  return <HoverContext.Provider value={value}>{children}</HoverContext.Provider>
}

export function useHover() {
  const ctx = useContext(HoverContext)
  if (!ctx) throw new Error("useHover must be used within HoverProvider")
  return ctx
}
