import { useEffect, useRef, useState } from 'react'
import './App.css'
import { createSupabaseClient, supabase as configuredSupabase } from './lib/supabase'

const visitorNavItems = ['Overview', 'Discover events', 'My registrations', 'My profile']
const workspaceNavItems = [...visitorNavItems, 'Manage events']
const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

const AUTH_MESSAGES = {
  'Invalid login credentials': 'Email or password is incorrect. Check them and try again.',
  'Email not confirmed': 'Confirm your email from the link we sent, then sign in.',
  'User already registered': 'An account with this email already exists. Sign in instead.',
  'Password should be at least 6 characters': 'Use a password with at least 8 characters.',
  'For security purposes, you can only request this after': 'Please wait a moment before requesting another code.',
}

function friendlyAuthMessage(message) {
  const value = String(message || '').trim()
  const match = Object.entries(AUTH_MESSAGES).find(([key]) => value.toLowerCase().includes(key.toLowerCase()))
  return match?.[1] || value || 'Authentication could not be completed. Please try again.'
}

async function responseError(response, fallback = 'Request could not be completed.') {
  const body = await response.json().catch(() => null)
  const error = body?.error
  if (error?.message) {
    const result = new Error(error.message)
    result.status = response.status
    result.code = error.code
    result.details = error.details
    result.requestId = error.request_id || response.headers.get('X-Request-ID')
    return result
  }
  const detail = body?.detail
  if (Array.isArray(detail)) {
    const result = new Error('Check the highlighted fields and try again.')
    result.status = response.status
    result.details = detail
    result.requestId = response.headers.get('X-Request-ID')
    return result
  }
  const result = new Error(typeof detail === 'string' ? detail : fallback)
  result.status = response.status
  result.requestId = response.headers.get('X-Request-ID')
  return result
}

function errorMessage(error, fallback) {
  const message = error?.message || fallback
  return error?.requestId ? `${message} (Reference: ${error.requestId})` : message
}

async function apiFetch(path, session, options = {}) {
  if (!API_URL) {
    throw new Error('Backend API URL is not configured. Set VITE_API_URL to the deployed API URL.')
  }
  const headers = { ...(options.headers || {}) }
  if (session) headers.Authorization = 'Bearer ' + session.access_token
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  let response
  try {
    response = await fetch(API_URL + path, { ...options, headers })
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Cannot reach the FlowPass API at ${API_URL}. Check that the Render service is available and FLOWPASS_ALLOWED_ORIGINS includes this Vercel origin.`, { cause: error })
    }
    throw error
  }
  if (!response.ok) throw await responseError(response)
  return response.status === 204 ? null : response.json()
}

function App() {
  const [activeItem, setActiveItem] = useState('Overview')
  const [showProfileForm, setShowProfileForm] = useState(false)
  const [showDocuments, setShowDocuments] = useState(false)
  const [session, setSession] = useState(null)
  const [supabase, setSupabase] = useState(configuredSupabase)
  const [profile, setProfile] = useState({ display_name: '', phone: '', location: '', bio: '', extra: {}, account_type: 'visitor' })
  const [profileForm, setProfileForm] = useState(profile)
  const [loadedProfileUserId, setLoadedProfileUserId] = useState(null)
  const [profileLoadError, setProfileLoadError] = useState(null)
  const [profileLoadAttempt, setProfileLoadAttempt] = useState(0)
  const [authMode, setAuthMode] = useState('phone')
  const [signupType, setSignupType] = useState('visitor')
  const [authForm, setAuthForm] = useState({ full_name: '', email: '', password: '', phone: '', otp: '' })
  const [showAuth, setShowAuth] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [documents, setDocuments] = useState([])
  const [documentMessage, setDocumentMessage] = useState('')
  const [organizations, setOrganizations] = useState([])
  const [organizationMembersState, setOrganizationMembersState] = useState({ organizationId: null, members: [] })
  const [consents, setConsents] = useState([])
  const [inviteForm, setInviteForm] = useState({ organization_id: '', email: '', phone: '', role: 'staff' })
  const [inviteMessage, setInviteMessage] = useState('')
  const [acceptInvitationMessage, setAcceptInvitationMessage] = useState('')
  const [organizationForm, setOrganizationForm] = useState({ name: '', slug: '', legal_name: '', organization_type: 'business', country: 'Kenya', public_email: '', public_phone: '', website_url: '', description: '' })
  const [organizationMessage, setOrganizationMessage] = useState('')
  const [eventForm, setEventForm] = useState({ organization_id: '', slug: '', title: '', event_type: 'general', description: '', venue: '', starts_at: '', ends_at: '', mode: 'queue', status: 'published', program: null, fields: [{ key: 'full_name', label: 'Full name', type: 'text', required: true, sensitive: false, sort_order: 0 }] })
  const [eventCreateMessage, setEventCreateMessage] = useState('')
  const [events, setEvents] = useState([])
  const [orgOperationsState, setOrgOperationsState] = useState({ organizationId: null, data: { events: [] } })
  const [eventDetails, setEventDetails] = useState(null)
  const [eventLoading, setEventLoading] = useState(false)
  const [eventMessage, setEventMessage] = useState('')
  const [registrations, setRegistrations] = useState([])
  const [checkIns, setCheckIns] = useState([])
  const [qrToken, setQrToken] = useState(() => new URLSearchParams(window.location.search).get('qr') || '')
  const [qrEvent, setQrEvent] = useState(null)
  const [createdEventShare, setCreatedEventShare] = useState(null)
  const [qrMessage, setQrMessage] = useState('')
  const [eventSlug] = useState(() => window.location.pathname.startsWith('/e/') ? decodeURIComponent(window.location.pathname.split('/')[2] || '') : '')
  const [publicEvent, setPublicEvent] = useState(null)
  const [workspaceContext, setWorkspaceContext] = useState('personal')
  const [backendAlert, setBackendAlert] = useState(null)
  const [registrationsMessage, setRegistrationsMessage] = useState('')
  const [consentsMessage, setConsentsMessage] = useState('')
  const [operationsMessage, setOperationsMessage] = useState('')
  const [membersMessage, setMembersMessage] = useState('')
  const alertTimer = useRef(null)
  const profileRefreshUser = useRef(null)
  const activeOrganization = organizations.find((membership) => membership.organization_id === workspaceContext)
  const orgOperations = orgOperationsState.organizationId === activeOrganization?.organization_id
    ? orgOperationsState.data
    : { events: [] }
  const organizationMembers = organizationMembersState.organizationId === activeOrganization?.organization_id
    ? organizationMembersState.members
    : []
  const hasOrganizationAccess = organizations.length > 0
  const roleNavItems = workspaceNavItems
  const activeWorkspaceLabel = activeOrganization
    ? `${activeOrganization.organizations?.name || 'Organization'} · ${activeOrganization.role}`
    : 'Personal workspace'

  const openSignUp = (type) => {
    setSignupType(type)
    setAuthMode(eventSlug || type === 'organizer' ? 'sign-up' : 'phone')
    setOtpSent(false)
    setShowAuth(true)
  }

  const openSignIn = () => {
    setAuthMode('sign-in')
    setOtpSent(false)
    setShowAuth(true)
  }

  const showBackendAlert = (message, type = 'success') => {
    setBackendAlert({ message, type, onDismiss: () => setBackendAlert(null) })
    window.clearTimeout(alertTimer.current)
    alertTimer.current = window.setTimeout(() => setBackendAlert(null), 5000)
  }

  const startAction = (message) => showBackendAlert(message, 'info')

  useEffect(() => {
    if (supabase || !API_URL) return undefined
    fetch(API_URL + '/api/v1/auth/config')
      .then(async (response) => {
        if (!response.ok) throw await responseError(response, 'Authentication configuration could not be loaded.')
        return response.json()
      })
      .then((config) => {
        if (config?.supabase_configured) setSupabase(createSupabaseClient(config.supabase_url, config.supabase_anon_key))
      })
      .catch((error) => showBackendAlert(errorMessage(error, 'The authentication service could not be reached. Try again shortly.'), 'error'))
    return undefined
  }, [supabase])

  useEffect(() => {
    if (!supabase) return undefined
    supabase.auth.getSession().then(({ data }) => setSession(data.session)).catch((error) => showBackendAlert(errorMessage(error, 'Your sign-in session could not be restored. Please sign in again.'), 'error'))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => listener.subscription.unsubscribe()
  }, [supabase])

  useEffect(() => {
    if (!session) return undefined
    let active = true
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    const profileRequest = API_URL
      ? apiFetch('/api/v1/profile', session, { signal: controller.signal })
      : Promise.reject(new Error('Backend API URL is not configured. Set VITE_API_URL to the deployed API URL.'))
    profileRequest.then((data) => {
        if (!active) return
        setProfile(data)
        setProfileForm(data)
        setLoadedProfileUserId(session.user.id)
        profileRefreshUser.current = null
        if (!data.display_name) setShowProfileForm(true)
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401 || error.code === 'authentication_required') {
          if (profileRefreshUser.current === session.user.id) {
            setProfileLoadError({ userId: session.user.id, message: 'The refreshed session was rejected by the backend. Please sign out and sign in again.' })
            return
          }
          profileRefreshUser.current = session.user.id
          supabase.auth.refreshSession().then(async ({ data }) => {
            if (!active) return
            if (data.session) {
              setSession(data.session)
              return
            }
            await supabase.auth.signOut().catch(() => {})
            setSession(null)
            setShowAuth(true)
            setAuthMode('sign-in')
            setAuthMessage('Your previous session expired. Please sign in again.')
          }).catch(() => {
            if (!active) return
            setSession(null)
            setShowAuth(true)
            setAuthMode('sign-in')
            setAuthMessage('Your previous session expired. Please sign in again.')
          })
          return
        }
        const message = error.name === 'AbortError'
          ? 'The workspace took too long to respond. Check that the backend is running and try again.'
          : error.name === 'TypeError'
            ? 'The FlowPass backend is unavailable. Start the backend API, then try again.'
          : error.message || 'Your account profile could not be loaded.'
        setProfileLoadError({ userId: session.user.id, message })
      })
    return () => { active = false; controller.abort(); window.clearTimeout(timeout) }
  }, [session, profileLoadAttempt, supabase])

  useEffect(() => {
    if (!session) return undefined
    apiFetch('/api/v1/events', session).then(setEvents).catch((error) => { const message = errorMessage(error, 'Events could not be loaded.'); setEventMessage(message); showBackendAlert(message, 'error') })
    apiFetch('/api/v1/tickets', session).then(setRegistrations).catch((error) => { const message = errorMessage(error, 'Your registrations could not be loaded.'); setRegistrationsMessage(message); showBackendAlert(message, 'error') })
    return undefined
  }, [session])

  useEffect(() => {
    if (!session) return undefined
    apiFetch('/api/v1/documents', session)
      .then(setDocuments)
      .catch((error) => { const message = errorMessage(error, 'Documents could not be loaded.'); setDocumentMessage(message); showBackendAlert(message, 'error') })
    return undefined
  }, [session])

  useEffect(() => {
    if (!session) return undefined
    apiFetch('/api/v1/organizations', session)
      .then(setOrganizations)
      .catch((error) => { const message = errorMessage(error, 'Organizations could not be loaded.'); setOrganizationMessage(message); showBackendAlert(message, 'error') })
    return undefined
  }, [session])

  useEffect(() => {
    if (!session || !activeOrganization) return undefined
    let active = true
    const organizationId = activeOrganization.organization_id
    apiFetch('/api/v1/organizations/' + organizationId + '/operations', session)
      .then((data) => { if (active) setOrgOperationsState({ organizationId, data }) })
      .catch((error) => { if (active) { const message = errorMessage(error, 'Live organization operations could not be loaded.'); setOrgOperationsState({ organizationId, data: { events: [] } }); setOperationsMessage(message); showBackendAlert(message, 'error') } })
    return () => { active = false }
  }, [session, activeOrganization])

  useEffect(() => {
    if (!session || !activeOrganization) return undefined
    let active = true
    const organizationId = activeOrganization.organization_id
    apiFetch('/api/v1/organizations/' + organizationId + '/members', session)
      .then((members) => { if (active) setOrganizationMembersState({ organizationId, members }) })
      .catch((error) => { if (active) { const message = errorMessage(error, 'Organization members could not be loaded.'); setOrganizationMembersState({ organizationId, members: [] }); setMembersMessage(message); showBackendAlert(message, 'error') } })
    return () => { active = false }
  }, [session, activeOrganization])

  useEffect(() => {
    if (!session) return undefined
    apiFetch('/api/v1/privacy/consents', session).then(setConsents).catch((error) => { const message = errorMessage(error, 'Consent history could not be loaded.'); setConsentsMessage(message); showBackendAlert(message, 'error') })
    return undefined
  }, [session])

  useEffect(() => {
    if (!eventSlug) return undefined
    apiFetch('/api/v1/public/events/' + encodeURIComponent(eventSlug), null)
      .then((data) => {
        setPublicEvent(data)
        setEventDetails(data)
        if (session) setActiveItem('Discover events')
        else setShowAuth(true)
      })
      .catch((error) => setQrMessage(error.message || 'This event link is no longer available.'))
    return undefined
  }, [eventSlug, session])

  useEffect(() => {
    if (!session || !qrToken) return undefined
    apiFetch('/api/v1/qr/' + encodeURIComponent(qrToken.trim().split('/').filter(Boolean).pop()) + '/event', session)
      .then(async (result) => {
        setActiveItem('Discover events')
        setQrEvent(result.event)
        setEventDetails(await apiFetch('/api/v1/events/' + result.event.id, session))
      })
      .catch((error) => setQrMessage(error.message))
    return undefined
  }, [session, qrToken])

  const signOut = async () => {
    startAction('Signing you out…')
    try {
      if (supabase) {
        const result = await supabase.auth.signOut()
        if (result.error) throw result.error
      }
      setSession(null)
      setShowAuth(false)
      setLoadedProfileUserId(null)
      setProfileLoadError(null)
      showBackendAlert('You have been signed out.')
    } catch (error) { showBackendAlert(error.message || 'Could not sign out.', 'error') }
  }

  const saveProfile = async () => {
    startAction('Saving your profile…')
    try {
      if (session) {
        const profilePayload = { ...profileForm }
        if (!profilePayload.national_id) delete profilePayload.national_id
        const updatedProfile = await apiFetch('/api/v1/profile', session, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(profilePayload),
        })
        setProfile(updatedProfile)
        showBackendAlert('Profile saved successfully.')
      } else {
        setProfile(profileForm)
        showBackendAlert('Profile saved locally.')
      }
      setShowProfileForm(false)
    } catch (error) { showBackendAlert(error.message || 'Profile could not be saved.', 'error') }
  }

  const uploadDocument = async (event) => {
    const file = event.target.files?.[0]
    if (!file || !session || !supabase) return
    startAction('Uploading your document securely…')
    if (file.size > 10 * 1024 * 1024) {
      setDocumentMessage('Files must be 10 MB or smaller.')
      showBackendAlert('Files must be 10 MB or smaller.', 'error')
      return
    }
    setDocumentMessage('Uploading securely…')
    let uploadedStoragePath = null
    try {
      const storagePath = session.user.id + '/' + crypto.randomUUID() + '-' + file.name
      const upload = await supabase.storage.from('profile-documents').upload(storagePath, file, { upsert: false })
      if (upload.error) throw upload.error
      uploadedStoragePath = storagePath
      const document = await apiFetch('/api/v1/documents', session, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storage_path: storagePath, original_name: file.name, mime_type: file.type || 'application/octet-stream', size_bytes: file.size, visibility: 'private' }),
      })
      uploadedStoragePath = null
      setDocuments([document, ...documents])
      setDocumentMessage('Document uploaded. It is private by default.')
      showBackendAlert('Document uploaded successfully.')
    } catch (error) {
      let message = error.message || 'The document could not be uploaded.'
      if (uploadedStoragePath) {
        const cleanup = await supabase.storage.from('profile-documents').remove([uploadedStoragePath])
        if (cleanup.error) message += ' The uploaded file could not be removed: ' + cleanup.error.message
      }
      setDocumentMessage(message)
      showBackendAlert(message, 'error')
    }
  }

  const deleteDocument = async (document) => {
    if (!session || !supabase) return
    startAction('Deleting your document…')
    try {
      const storageResult = await supabase.storage.from('profile-documents').remove([document.storage_path])
      if (storageResult.error) throw storageResult.error
      await apiFetch('/api/v1/documents/' + document.id, session, {
        method: 'DELETE',
      })
      setDocuments(documents.filter((item) => item.id !== document.id))
      showBackendAlert('Document deleted successfully.')
    } catch (error) { showBackendAlert(error.message || 'The document could not be deleted.', 'error') }
  }

  const updateDocumentVisibility = async (document, visibility) => {
    if (!session) return
    startAction('Updating document sharing…')
    try {
      const updated = await apiFetch('/api/v1/documents/' + document.id, session, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility }),
      })
      setDocuments(documents.map((item) => item.id === updated.id ? updated : item))
      showBackendAlert('Document visibility updated.')
    } catch (error) { showBackendAlert(error.message || 'Document visibility could not be updated.', 'error') }
  }

  const createOrganization = async (event) => {
    event.preventDefault()
    setOrganizationMessage('')
    startAction('Creating your organization…')
    try {
      const organization = await apiFetch('/api/v1/organizations', session, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(Object.entries(organizationForm).filter(([, value]) => value !== ''))),
      })
      setOrganizations([{ organization_id: organization.id, role: 'owner', organizations: organization }, ...organizations])
      setWorkspaceContext(organization.id)
      setOrganizationForm({ name: '', slug: '', legal_name: '', organization_type: 'business', country: 'Kenya', public_email: '', public_phone: '', website_url: '', description: '' })
      setOrganizationMessage('Organization created.')
      showBackendAlert('Organization created successfully.')
    } catch (error) { setOrganizationMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const submitOrganizationVerification = async (organizationId) => {
    startAction('Submitting organization verification…')
    try {
      const result = await apiFetch('/api/v1/organizations/' + organizationId + '/submit-verification', session, { method: 'POST' })
      setOrganizations(organizations.map((membership) => membership.organization_id === organizationId ? { ...membership, organizations: { ...membership.organizations, ...result } } : membership))
      showBackendAlert('Organization submitted for verification.')
    } catch (error) { showBackendAlert(error.message, 'error') }
  }

  const exportMyData = async () => {
    startAction('Preparing your data export…')
    try {
      const data = await apiFetch('/api/v1/privacy/export', session)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'flowpass-data-export.json'
      link.click()
      URL.revokeObjectURL(url)
      showBackendAlert('Your data export is ready.')
    } catch (error) { showBackendAlert(error.message, 'error') }
  }

  const requestDeletion = async () => {
    if (!window.confirm('Request deletion of your FlowPass data? This will start a review process.')) return
    startAction('Submitting your deletion request…')
    try {
      await apiFetch('/api/v1/privacy/deletion-requests', session, { method: 'POST', body: JSON.stringify({}) })
      showBackendAlert('Your deletion request has been submitted.')
    } catch (error) { showBackendAlert(error.message, 'error') }
  }

  const revokeConsent = async (eventId) => {
    startAction('Revoking consent for this event…')
    try {
      await apiFetch('/api/v1/privacy/consents/' + eventId + '/revoke', session, { method: 'POST' })
      setConsents(consents.map((item) => item.event_id === eventId ? { ...item, action: 'revoked' } : item))
      showBackendAlert('Consent revoked for this event.')
    } catch (error) { showBackendAlert(error.message, 'error') }
  }

  const inviteMember = async (event) => {
    event.preventDefault()
    setInviteMessage('')
    if (Boolean(inviteForm.email) === Boolean(inviteForm.phone)) {
      setInviteMessage('Provide exactly one email address or phone number.')
      return
    }
    startAction('Creating the team invitation…')
    try {
      const invitation = { role: inviteForm.role }
      if (inviteForm.email) invitation.email = inviteForm.email
      if (inviteForm.phone) invitation.phone = inviteForm.phone
      const result = await apiFetch('/api/v1/organizations/' + inviteForm.organization_id + '/invitations', session, { method: 'POST', body: JSON.stringify(invitation) })
      setInviteMessage('Invitation created. Share this one-time token securely: ' + result.token)
      setInviteForm({ ...inviteForm, email: '', phone: '' })
      showBackendAlert('Invitation created successfully.')
    } catch (error) { setInviteMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const acceptInvitation = async (token) => {
    setAcceptInvitationMessage('')
    startAction('Accepting your team invitation…')
    try {
      const membership = await apiFetch('/api/v1/invitations/' + encodeURIComponent(token) + '/accept', session, { method: 'POST' })
      const nextOrganizations = await apiFetch('/api/v1/organizations', session)
      setOrganizations(nextOrganizations)
      setWorkspaceContext(membership.org_id)
      setAcceptInvitationMessage('Invitation accepted. Your organization workspace is ready.')
      showBackendAlert('Invitation accepted successfully.')
    } catch (error) {
      setAcceptInvitationMessage(error.message || 'Invitation could not be accepted.')
      showBackendAlert(error.message || 'Invitation could not be accepted.', 'error')
    }
  }

  const transferOwnership = async (newOwnerUserId) => {
    if (!activeOrganization || !window.confirm('Transfer ownership of ' + activeOrganization.organizations?.name + '? You will become an administrator.')) return
    startAction('Transferring organization ownership…')
    try {
      await apiFetch('/api/v1/organizations/' + activeOrganization.organization_id + '/transfer-ownership', session, {
        method: 'POST',
        body: JSON.stringify({ new_owner_user_id: newOwnerUserId }),
      })
      setOrganizations(await apiFetch('/api/v1/organizations', session))
      showBackendAlert('Organization ownership transferred.')
    } catch (error) {
      showBackendAlert(error.message || 'Organization ownership could not be transferred.', 'error')
    }
  }

  const createEvent = async (event) => {
    event.preventDefault()
    setEventCreateMessage('')
    startAction('Creating and publishing your event…')
    try {
      const created = await apiFetch('/api/v1/organizations/' + eventForm.organization_id + '/events', session, { method: 'POST', body: JSON.stringify({ slug: eventForm.slug, title: eventForm.title, event_type: eventForm.event_type, description: eventForm.description || null, venue: eventForm.venue || null, starts_at: eventForm.starts_at ? new Date(eventForm.starts_at).toISOString() : null, ends_at: eventForm.ends_at ? new Date(eventForm.ends_at).toISOString() : null, mode: eventForm.mode, status: eventForm.status }) })
      await apiFetch('/api/v1/events/' + created.id + '/fields', session, { method: 'PUT', body: JSON.stringify(eventForm.fields || []) })
      if (eventForm.mode === 'queue') await apiFetch('/api/v1/events/' + created.id + '/services', session, { method: 'PUT', body: JSON.stringify([{ name: 'General queue', prefix: 'GEN' }]) })
      let programUrl = ''
      if (eventForm.program && supabase) {
        const path = session.user.id + '/' + created.id + '-' + eventForm.program.name.replace(/[^a-zA-Z0-9._-]/g, '-')
        const upload = await supabase.storage.from('event-programs').upload(path, eventForm.program, { upsert: true, contentType: eventForm.program.type })
        if (upload.error) throw new Error('Event created, but the program upload failed: ' + upload.error.message)
        programUrl = supabase.storage.from('event-programs').getPublicUrl(path).data.publicUrl
        await apiFetch('/api/v1/events/' + created.id, session, { method: 'PATCH', body: JSON.stringify({ program_url: programUrl, program_name: eventForm.program.name }) })
      }
      setEvents([created, ...events])
      const registrationUrl = window.location.origin + '/e/' + encodeURIComponent(created.slug)
      setCreatedEventShare({ ...created, registrationUrl, programUrl })
      setEventForm({ ...eventForm, slug: '', title: '', description: '', venue: '', starts_at: '', ends_at: '', program: null })
      setEventCreateMessage('Event published. Share the QR code or registration link below.')
      showBackendAlert('Event published successfully.')
    } catch (error) { setEventCreateMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const openEvent = async (event) => {
    setEventLoading(true)
    setEventMessage('')
    startAction('Loading event details…')
    try { setEventDetails(await apiFetch('/api/v1/events/' + event.id, session)) } catch (error) { setEventMessage(error.message); showBackendAlert(error.message, 'error') } finally { setEventLoading(false) }
  }

  const joinQueue = async (eventId, serviceId, submittedData, fieldsShared) => {
    startAction('Joining the event queue…')
    try {
      const ticket = await apiFetch('/api/v1/events/' + eventId + '/consent-queue', session, { method: 'POST', body: JSON.stringify({ service_id: serviceId, fields_shared: fieldsShared, submitted_data: submittedData }) })
      setRegistrations([ticket, ...registrations])
      setEventMessage(`You joined the queue. Your number is ${ticket.number}.`)
      setActiveItem('My registrations')
      showBackendAlert(`You joined the queue. Your number is ${ticket.number}.`)
    } catch (error) { setEventMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const checkIn = async (eventId, submittedData, fieldsShared) => {
    startAction('Recording your attendance…')
    try {
      const result = await apiFetch('/api/v1/events/' + eventId + '/check-in', session, { method: 'POST', body: JSON.stringify({ fields_shared: fieldsShared, submitted_data: submittedData }) })
      setCheckIns([result, ...checkIns.filter((item) => item.event_id !== result.event_id)])
      const message = result.state === 'out' ? 'You are checked out successfully.' : 'You are checked in successfully.'
      setEventMessage(message)
      showBackendAlert(message)
      return result
    } catch (error) { setEventMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const issueEntry = async (eventId, submittedData, fieldsShared) => {
    startAction('Issuing your entry ticket…')
    try {
      const result = await apiFetch('/api/v1/events/' + eventId + '/entry', session, { method: 'POST', body: JSON.stringify({ fields_shared: fieldsShared, submitted_data: submittedData }) })
      setEventMessage('Your entry ticket is ready: ' + result.ticket_code)
      showBackendAlert('Entry ticket issued successfully.')
      return result
    } catch (error) { setEventMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const refreshOperations = async () => {
    if (!session || !activeOrganization) return
    const organizationId = activeOrganization.organization_id
    const data = await apiFetch('/api/v1/organizations/' + organizationId + '/operations', session)
    setOrgOperationsState({ organizationId, data })
  }

  const callNext = async (eventId, serviceId) => {
    try {
      await apiFetch('/api/v1/events/' + eventId + '/queue/next?service_id=' + encodeURIComponent(serviceId), session, { method: 'POST' })
      showBackendAlert('Next ticket called.')
      await refreshOperations()
    } catch (error) { showBackendAlert(error.message, 'error') }
  }

  const updateTicket = async (ticketId, status) => {
    try {
      await apiFetch('/api/v1/tickets/' + ticketId + '/action', session, { method: 'POST', body: JSON.stringify({ status }) })
      showBackendAlert('Ticket updated.')
      await refreshOperations()
    } catch (error) { showBackendAlert(error.message, 'error') }
  }

  const resolveQr = async (event) => {
    event.preventDefault()
    setQrMessage('')
    setQrEvent(null)
    const token = qrToken.trim().split('/').filter(Boolean).pop()
    if (!token) { setQrMessage('Paste or scan an event QR code first.'); showBackendAlert('Paste or scan an event QR code first.', 'error'); return }
    startAction('Looking up the event QR code…')
    try { setQrEvent((await apiFetch('/api/v1/qr/' + encodeURIComponent(token) + '/event', session)).event); showBackendAlert('Event loaded from the QR code.') } catch (error) { setQrMessage(error.message); showBackendAlert(error.message, 'error') }
  }

  const submitAuth = async (event) => {
    event.preventDefault()
    if (!supabase) return
    startAction(authMode === 'phone' && !otpSent ? 'Sending your verification code…' : authMode === 'phone' ? 'Verifying your code…' : authMode === 'sign-in' ? 'Signing you in…' : 'Creating your account…')
    setAuthLoading(true)
    setAuthMessage('')
    try {
      let result
      if (authMode === 'phone') {
        result = otpSent
          ? await supabase.auth.verifyOtp({ phone: authForm.phone, token: authForm.otp, type: 'sms' })
          : await supabase.auth.signInWithOtp({ phone: authForm.phone, options: { shouldCreateUser: true, data: { full_name: authForm.full_name, account_type: 'visitor' } } })
        if (result.error) { const message = friendlyAuthMessage(result.error.message); setAuthMessage(message); showBackendAlert(message, 'error') }
        else if (!otpSent) { setOtpSent(true); setAuthMessage('Code sent. Check your phone to continue.'); showBackendAlert('Verification code sent.') }
        else showBackendAlert('Signed in successfully.')
        return
      }
      result = authMode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email: authForm.email, password: authForm.password })
        : await supabase.auth.signUp({ email: authForm.email, password: authForm.password, options: { data: { full_name: authForm.full_name, account_type: signupType } } })
      if (result.error) { const message = friendlyAuthMessage(result.error.message); setAuthMessage(message); showBackendAlert(message, 'error') }
      else if (authMode === 'sign-in') {
        setAuthMessage('')
        showBackendAlert('Signed in successfully.')
      } else if (result.data?.session) {
        // Email confirmation is intentionally disabled for low-friction signup.
        // Users can verify their email later from account settings.
        setAuthMessage('')
        showBackendAlert('Account created. You can continue now; verify your email later from your profile.')
      } else {
        // Without a session, queue APIs cannot authenticate the new account.
        const message = 'Your account was created, but this project still requires email confirmation. Disable “Confirm email” in Supabase Auth settings, then try again.'
        setAuthMessage(message)
        showBackendAlert(message, 'error')
      }
    } catch (error) {
      const message = friendlyAuthMessage(error.message)
      setAuthMessage(message)
      showBackendAlert(message, 'error')
    } finally { setAuthLoading(false) }
  }

  if (!supabase && !showAuth) {
    return <LandingPage onGetStarted={openSignUp} onSignIn={openSignIn} alert={backendAlert} />
  }

  if (!supabase) {
    return <AuthScreen mode={authMode} form={authForm} message={authMessage} loading={authLoading} otpSent={otpSent} onChange={setAuthForm} onSubmit={submitAuth} onModeChange={(mode) => { setAuthMode(mode); setOtpSent(false); setAuthMessage('') }} onBack={() => setShowAuth(false)} configured={false} signupType={signupType} onSignupTypeChange={setSignupType} alert={backendAlert} />
  }

  if (!session && !showAuth) {
    return <LandingPage onGetStarted={openSignUp} onSignIn={openSignIn} alert={backendAlert} />
  }

  if (!session) {
    return <AuthScreen mode={authMode} form={authForm} message={authMessage} loading={authLoading} otpSent={otpSent} onChange={setAuthForm} onSubmit={submitAuth} onModeChange={(mode) => { setAuthMode(mode); setOtpSent(false); setAuthMessage('') }} onBack={() => setShowAuth(false)} configured signupType={signupType} onSignupTypeChange={setSignupType} alert={backendAlert} />
  }

  if (loadedProfileUserId !== session.user.id) {
    const accountError = profileLoadError?.userId === session.user.id ? profileLoadError.message : ''
    const retryProfileLoad = () => { setProfileLoadError(null); setProfileLoadAttempt((attempt) => attempt + 1) }
    return <main className="account-state-screen"><div className="account-state-card"><span className="eyebrow">{accountError ? 'Account unavailable' : 'Loading account'}</span><h1>{accountError ? 'We could not load your workspace.' : 'Preparing your FlowPass workspace.'}</h1><p>{accountError || 'Getting your account role and tools ready.'}</p>{accountError ? <div className="account-state-actions"><button className="primary-button" onClick={retryProfileLoad} type="button">Try again</button><button className="outline-button" onClick={signOut} type="button">Back to home</button></div> : <button className="outline-button" onClick={signOut} type="button">Cancel and go back</button>}</div></main>
  }

  return (
    <div className="app-shell">
      <BackendAlert alert={backendAlert} />
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">F</span><span>FlowPass</span></div>
        <div className="profile-mini"><div className="avatar">{getInitials(profile.display_name)}</div><div><strong>{profile.display_name || 'Your profile'}</strong><span className="account-role">{activeWorkspaceLabel}</span></div></div>
        <nav aria-label="Primary navigation">
          <span className="nav-label">{hasOrganizationAccess ? 'Personal and organization tools' : 'Personal tools'}</span>
          {roleNavItems.map((item) => (
            <button className={`nav-item ${activeItem === item ? 'active' : ''}`} key={item} onClick={() => setActiveItem(item)} type="button">
              <span className="nav-icon">{getNavIcon(item)}</span>{item}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button className="nav-item" type="button"><span className="nav-icon">?</span>Help center</button>
          <button className="nav-item" onClick={signOut} type="button"><span className="nav-icon">↪</span>{session ? 'Sign out' : 'Exit preview'}</button>
        </div>
      </aside>

      <main className={`main-content page-${activeItem.toLowerCase().replaceAll(' ', '-')}`}>
        <header className="topbar">
          <div><span className="eyebrow">{activeOrganization ? 'Organization workspace' : 'Personal workspace'}</span><h1>{activeItem}</h1></div>
          <div className="topbar-actions"><label className="context-switcher"><span>Workspace</span><select value={workspaceContext} onChange={(event) => { setWorkspaceContext(event.target.value); setActiveItem('Overview') }} aria-label="Switch workspace"><option value="personal">Personal workspace</option>{organizations.map((membership) => <option key={membership.organization_id} value={membership.organization_id}>{membership.organizations?.name || 'Organization workspace'}</option>)}</select></label><span className="role-label">{activeWorkspaceLabel}</span><button className="icon-button" aria-label="Notifications" type="button">♢</button><div className="topbar-avatar">{getInitials(profile.display_name)}</div></div>
        </header>

        {activeItem === 'Manage events' && <OrganizationWorkspace organizations={organizations} activeOrganization={activeOrganization} organizationMembers={organizationMembers} membersMessage={membersMessage} operationsMessage={operationsMessage} onTransferOwnership={transferOwnership} form={organizationForm} message={organizationMessage} onChange={setOrganizationForm} onSubmit={createOrganization} onSubmitVerification={submitOrganizationVerification} inviteForm={inviteForm} inviteMessage={inviteMessage} onInviteChange={setInviteForm} onInvite={inviteMember} acceptInvitationMessage={acceptInvitationMessage} onAcceptInvitation={acceptInvitation} eventForm={eventForm} eventMessage={eventCreateMessage} createdEventShare={createdEventShare} onEventChange={setEventForm} onEventSubmit={createEvent} operations={orgOperations} onRefreshOperations={refreshOperations} onCallNext={callNext} onTicketAction={updateTicket} />}
        {activeItem === 'Discover events' && <EventDiscovery events={events} details={eventDetails || publicEvent} loading={eventLoading} message={eventMessage} onOpen={openEvent} onJoin={joinQueue} onCheckIn={checkIn} onEntry={issueEntry} onBack={() => setEventDetails(null)} qrToken={qrToken} qrEvent={qrEvent} qrMessage={qrMessage} onQrToken={setQrToken} onResolveQr={resolveQr} />}
        {activeItem === 'My registrations' && <RegistrationWorkspace registrations={registrations} message={registrationsMessage} />}
        {activeItem === 'My profile' && <ProfileWorkspace profile={profile} consents={consents} consentsMessage={consentsMessage} onRevokeConsent={revokeConsent} onEdit={() => { setProfileForm(profile); setShowProfileForm(true) }} onDocuments={() => setShowDocuments(true)} onExport={exportMyData} onRequestDeletion={requestDeletion} />}
        {activeItem === 'Overview' && <OverviewWorkspace hasOrganizationAccess={hasOrganizationAccess} profile={profile} organizations={organizations} events={events} registrations={registrations} onNavigate={setActiveItem} onEditProfile={() => { setProfileForm(profile); setShowProfileForm(true) }} onDocuments={() => setShowDocuments(true)} />}
        <div className="legacy-overview">
        <section className={['Manage events', 'Discover events', 'My registrations', 'My profile'].includes(activeItem) ? 'hidden' : 'welcome-card'}>
          <div><span className="eyebrow light">Tuesday, 03 December 2026</span><h2>Good morning, {profile.display_name?.split(' ')[0] || 'there'}.</h2><p>Your FlowPass profile is ready to help you move through every registration faster.</p></div>
          <div className="welcome-art" aria-hidden="true"><span>✦</span><span>⌁</span><span>✦</span></div>
        </section>

        <section className={activeItem !== 'Overview' ? 'hidden' : 'section-heading'}><div><span className="eyebrow">Get started</span><h2>Complete your profile</h2></div><span className="progress-label">40% complete</span></section>
        <div className={activeItem !== 'Overview' ? 'hidden' : 'progress-track'}><span style={{ width: '40%' }} /></div>

        <section className={activeItem !== 'Overview' ? 'hidden' : 'profile-grid'}>
          <div className="profile-card card"><div className="card-icon purple">⌂</div><div className="card-content"><span className="status-pill">In progress</span><h3>Personal information</h3><p>Add your contact details and preferences so forms can be prefilled for you.</p><button className="text-button" onClick={() => { setProfileForm(profile); setShowProfileForm(true) }} type="button">Continue setup <span>→</span></button></div></div>
          <div className="profile-card card muted-card"><div className="card-icon peach">▤</div><div className="card-content"><span className="status-pill muted">Private by default</span><h3>Documents</h3><p>Securely store your CVs and certificates for applications and events.</p><button className="text-button" onClick={() => setShowDocuments(true)} type="button">Manage documents <span>→</span></button></div></div>
        </section>

        <section className="section-heading events-heading"><div><span className="eyebrow">For you</span><h2>Upcoming registrations</h2></div><button className="outline-button" type="button">Browse events <span>→</span></button></section>
        <div className="empty-state card"><div className="empty-icon">✦</div><h3>Nothing booked yet</h3><p>Discover events, services, and appointments that match your interests.</p><button className="primary-button" type="button">Explore opportunities</button></div>
        </div>
      </main>

      {showProfileForm && <div className="modal-backdrop" role="presentation" onClick={() => setShowProfileForm(false)}>
        <div className="modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
          <button className="modal-close" onClick={() => setShowProfileForm(false)} aria-label="Close" type="button">×</button>
          <span className="eyebrow">Profile setup</span><h2 id="profile-dialog-title">Tell us about yourself</h2><p className="modal-copy">This information stays private until you choose to share it with an organization.</p>
          <div className="form-two-col"><label>Full name<input value={profileForm.display_name || ''} onChange={(event) => setProfileForm({ ...profileForm, display_name: event.target.value })} required /></label><label>Preferred name<input value={profileForm.preferred_name || ''} onChange={(event) => setProfileForm({ ...profileForm, preferred_name: event.target.value })} /></label></div><div className="form-two-col"><label>Phone number<input value={profileForm.phone || ''} onChange={(event) => setProfileForm({ ...profileForm, phone: event.target.value })} placeholder="+254 700 000 000" /></label><label>Preferred language<select value={profileForm.preferred_language || 'en'} onChange={(event) => setProfileForm({ ...profileForm, preferred_language: event.target.value })}><option value="en">English</option><option value="sw">Kiswahili</option></select></label></div><div className="form-two-col"><label>Location<input value={profileForm.location || ''} onChange={(event) => setProfileForm({ ...profileForm, location: event.target.value })} placeholder="Nairobi, Kenya" /></label><label>Nationality<input value={profileForm.nationality || ''} onChange={(event) => setProfileForm({ ...profileForm, nationality: event.target.value })} /></label></div><div className="form-two-col"><label>Date of birth<input type="date" value={profileForm.date_of_birth || ''} onChange={(event) => setProfileForm({ ...profileForm, date_of_birth: event.target.value })} /></label><label>National ID <span className="field-hint">(optional)</span><input value={profileForm.national_id || ''} onChange={(event) => setProfileForm({ ...profileForm, national_id: event.target.value })} /></label></div><label>About you<textarea value={profileForm.bio || ''} onChange={(event) => setProfileForm({ ...profileForm, bio: event.target.value })} placeholder="A short introduction or anything organizers should know." rows="3" /></label><label>Accessibility needs <span className="field-hint">(optional)</span><textarea value={profileForm.accessibility_needs || ''} onChange={(event) => setProfileForm({ ...profileForm, accessibility_needs: event.target.value })} placeholder="Tell service providers how to make your visit easier." rows="2" /></label>
          <button className="primary-button full-width" onClick={saveProfile} type="button">Save profile</button>
        </div>
      </div>}
      {showDocuments && <div className="modal-backdrop" role="presentation" onClick={() => setShowDocuments(false)}>
        <div className="modal documents-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="documents-dialog-title">
          <button className="modal-close" onClick={() => setShowDocuments(false)} aria-label="Close" type="button">×</button>
          <span className="eyebrow">Private storage</span><h2 id="documents-dialog-title">Your documents</h2><p className="modal-copy">Files are private unless you explicitly allow approved organizations to access them.</p>
          <label className="upload-button">+ Upload document<input type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" onChange={uploadDocument} /></label>
          {documentMessage && <p className="document-message">{documentMessage}</p>}
          <div className="document-list">
            {documents.length === 0 && <p className="document-empty">No documents uploaded yet.</p>}
            {documents.map((document) => <div className="document-row" key={document.id}><div><strong>{document.original_name}</strong><span>{formatBytes(document.size_bytes)}</span></div><select value={document.visibility} onChange={(event) => updateDocumentVisibility(document, event.target.value)} aria-label={'Sharing setting for ' + document.original_name}><option value="private">Private</option><option value="approved_organizations">Share with approved organizations</option></select><button className="delete-button" onClick={() => deleteDocument(document)} type="button">Delete</button></div>)}
          </div>
        </div>
      </div>}
    </div>
  )
}

function getNavIcon(item) {
  return { Overview: '◉', 'Manage events': '⌂', 'My profile': '○', 'My registrations': '▣', 'Discover events': '⌕' }[item]
}

function getInitials(name) {
  return name?.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'FP'
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? Math.round(bytes / 1024) + ' KB' : (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function OverviewWorkspace({ hasOrganizationAccess, profile, organizations, events, registrations, onNavigate, onEditProfile, onDocuments }) {
  const firstName = profile.display_name?.split(' ')[0] || 'there'
  if (hasOrganizationAccess) return <section className="role-overview organizer-overview">
    <section className="welcome-card role-welcome organizer-welcome"><div><span className="eyebrow light">Organizer control center</span><h2>Good morning, {firstName}.</h2><p>Build smoother event experiences and keep your community moving.</p></div><div className="welcome-art" aria-hidden="true"><span>✦</span><span>◌</span><span>✦</span></div></section>
    <div className="role-stats"><button className="role-stat card" onClick={() => onNavigate('Manage events')} type="button"><span className="stat-icon purple">⌂</span><span><small>Workspaces</small><strong>{organizations.length}</strong><em>Manage organizations →</em></span></button><button className="role-stat card" onClick={() => onNavigate('Discover events')} type="button"><span className="stat-icon peach">◫</span><span><small>Published events</small><strong>{events.length}</strong><em>View event activity →</em></span></button><div className="role-stat card"><span className="stat-icon green">✓</span><span><small>Workspace status</small><strong>Ready</strong><em>Everything is up to date</em></span></div></div>
    <div className="role-columns"><div className="card role-action-card"><span className="eyebrow">Next step</span><h3>Set up your first workspace</h3><p>Create an organization, publish an event, and give attendees a simple way to join.</p><button className="primary-button" onClick={() => onNavigate('Manage events')} type="button">Manage organizations and events <span>→</span></button></div><div className="card role-action-card role-quick-links"><span className="eyebrow">Quick access</span><h3>Keep things moving</h3><button onClick={() => onNavigate('Manage events')} type="button">Create an organization <span>→</span></button><button onClick={() => onNavigate('Manage events')} type="button">Configure event rules and shared fields <span>→</span></button><button onClick={() => onNavigate('Discover events')} type="button">Preview public events <span>→</span></button><button onClick={onEditProfile} type="button">Update your profile <span>→</span></button></div></div>
  </section>
  return <section className="role-overview visitor-overview">
    <section className="welcome-card role-welcome visitor-welcome"><div><span className="eyebrow light">Your personal pass</span><h2>Good morning, {firstName}.</h2><p>Discover opportunities, join queues, and keep every registration in one place.</p></div><div className="welcome-art" aria-hidden="true"><span>✦</span><span>◌</span><span>✦</span></div></section>
    <div className="role-stats"><button className="role-stat card" onClick={() => onNavigate('My registrations')} type="button"><span className="stat-icon purple">▣</span><span><small>My registrations</small><strong>{registrations.length}</strong><em>Track your place →</em></span></button><button className="role-stat card" onClick={() => onNavigate('Discover events')} type="button"><span className="stat-icon peach">⌕</span><span><small>Discover events</small><strong>{events.length}</strong><em>Find something new →</em></span></button><div className="role-stat card"><span className="stat-icon green">✓</span><span><small>Profile status</small><strong>{profile.display_name ? 'Ready' : '40%'}</strong><em>Complete your details</em></span></div></div>
    <div className="role-columns"><div className="card role-action-card"><span className="eyebrow">Recommended for you</span><h3>Find your next opportunity</h3><p>Browse published events and join a service queue with the details you choose to share.</p><button className="primary-button" onClick={() => onNavigate('Discover events')} type="button">Explore events <span>→</span></button></div><div className="card role-action-card role-quick-links"><span className="eyebrow">Your essentials</span><h3>Stay in control</h3><button onClick={onEditProfile} type="button">Update your personal profile <span>→</span></button><button onClick={onDocuments} type="button">Manage private documents <span>→</span></button><button onClick={() => onNavigate('My profile')} type="button">Review privacy and sharing controls <span>→</span></button><button onClick={() => onNavigate('My registrations')} type="button">View my registrations <span>→</span></button></div></div>
  </section>
}

function ProfileWorkspace({ profile, consents, consentsMessage, onRevokeConsent, onEdit, onDocuments, onExport, onRequestDeletion }) {
  return (
    <section className="organization-workspace">
      <div className="section-heading"><div><span className="eyebrow">Personal account</span><h2>Your profile and data</h2></div></div>
      <div className="organization-grid">
        <div className="card organization-form">
          <h3>Personal details</h3>
          <p>{profile.display_name || 'Add your name'}{profile.phone ? ` · ${profile.phone}` : ' · Add a phone number to speed up registrations.'}</p>
          <p>Update your profile information here. Event responses are shared only when you select them during registration.</p>
          <button className="primary-button" onClick={onEdit} type="button">Update profile</button>
        </div>
        <div className="card organization-list">
          <h3>Private documents</h3>
          <p>{profile.extra?.document_count ? `${profile.extra.document_count} documents stored.` : 'Your documents stay private unless you choose to share them with approved organizations.'}</p>
          <button className="outline-button" onClick={onDocuments} type="button">Manage document access</button>
        </div>
      </div>
      <div className="card organization-list">
        <h3>Event data sharing</h3>
        <p>Review your event consent history. You can revoke a granted consent at any time.</p>{consentsMessage && <p className="inline-error" role="alert">{consentsMessage}</p>}
        {consents.length === 0
          ? <p className="document-empty">No event consents recorded yet.</p>
          : consents.map((consent) => <div className="organization-row" key={consent.id}>
            <div><strong>{consent.event_id}</strong><span>{consent.action} · {consent.purpose}</span></div>
            {consent.action === 'granted' && <button className="outline-button" onClick={() => onRevokeConsent(consent.event_id)} type="button">Revoke consent</button>}
          </div>)}
      </div>
      <div className="card organization-list">
        <h3>Your data controls</h3>
        <p>Download a copy of your profile, document metadata, consent history, and registrations, or request deletion.</p>
        <div className="form-two-col"><button className="outline-button" onClick={onExport} type="button">Export my data</button><button className="outline-button" onClick={onRequestDeletion} type="button">Request data deletion</button></div>
      </div>
    </section>
  )
}

function EventDiscovery({ events, details, loading, message, onOpen, onJoin, onCheckIn, onEntry, onBack, qrToken, qrEvent, qrMessage, onQrToken, onResolveQr }) {
  if (details) return <EventDetail key={details.event.id} details={details} message={message} onJoin={onJoin} onCheckIn={onCheckIn} onEntry={onEntry} onBack={onBack} />
  return <section className="organization-workspace"><div className="section-heading"><div><span className="eyebrow">Discover</span><h2>Available events</h2></div></div><div className="card qr-lookup"><h3>Have an event QR code?</h3><p>Scan it with your phone, or paste the QR link/token below to view event information.</p><form onSubmit={onResolveQr}><input value={qrToken} onChange={(event) => onQrToken(event.target.value)} placeholder="Paste QR link or token" aria-label="Event QR code" /><button className="primary-button" type="submit">View event</button></form>{qrMessage && <p className="organization-message">{qrMessage}</p>}{qrEvent && <div className="qr-result"><strong>{qrEvent.title}</strong><span>{qrEvent.mode} · {formatDate(qrEvent.starts_at)}</span></div>}</div>{message && <p className="organization-message">{message}</p>}{loading && <p className="document-empty">Loading event…</p>}<div className="organization-grid">{events.length === 0 && !loading && <div className="card organization-list"><p className="document-empty">No published events are available yet. Ask the organizer for their QR code.</p></div>}{events.map((event) => <button className="card event-card" key={event.id} onClick={() => onOpen(event)} type="button"><span className="status-pill">{event.mode}</span><h3>{event.title}</h3><p>{formatDate(event.starts_at)}{event.ends_at ? ` – ${formatDate(event.ends_at)}` : ''}</p><span className="text-button">View event →</span></button>)}</div></section>
}

function BackendAlert({ alert }) {
  if (!alert) return null
  return <div className={`backend-alert ${alert.type}`} role={alert.type === 'error' ? 'alert' : 'status'} aria-live="assertive"><span aria-hidden="true">{alert.type === 'error' ? '!' : alert.type === 'info' ? '…' : '✓'}</span><p>{alert.message}</p><button type="button" onClick={alert.onDismiss} aria-label="Dismiss notification">×</button></div>
}

function EventDetail({ details, message, onJoin, onCheckIn, onEntry, onBack }) {
  const [serviceId, setServiceId] = useState(details.services[0]?.id || '')
  const [values, setValues] = useState({})
  const [sharedFields, setSharedFields] = useState([])
  const fields = details.fields || []
  const submittedData = Object.fromEntries(fields
    .filter((field) => sharedFields.includes(field.key) && values[field.key] !== undefined && values[field.key] !== '')
    .map((field) => [field.key, values[field.key]]))
  const missingRequiredFields = fields.some((field) => field.required && (
    !sharedFields.includes(field.key) || !String(values[field.key] || '').trim()
  ))
  const noServices = details.event.mode === 'queue' && details.services.length === 0
  const actionLabel = details.event.mode === 'attendance'
    ? 'Check in / out'
    : details.event.mode === 'ticketed'
      ? 'Get entry ticket'
      : 'Join queue'
  const submit = () => {
    if (details.event.mode === 'attendance') return onCheckIn(details.event.id, submittedData, sharedFields.filter((key) => key in submittedData))
    if (details.event.mode === 'ticketed') return onEntry(details.event.id, submittedData, sharedFields.filter((key) => key in submittedData))
    return onJoin(details.event.id, serviceId, submittedData, sharedFields.filter((key) => key in submittedData))
  }

  return (
    <section className="organization-workspace">
      <button className="text-button" onClick={onBack} type="button">← Back to events</button>
      <div className="section-heading"><div><span className="eyebrow">{details.event.mode === 'ticketed' ? 'Event entry' : 'Event details'}</span><h2>{details.event.title}</h2></div></div>
      <div className="card organization-form attendee-event-form">
        <p>{formatDate(details.event.starts_at)}</p>
        <p>{details.event.venue || 'Venue to be announced'}</p>
        {details.event.mode === 'queue' && !noServices && <label>Service<select value={serviceId} onChange={(event) => setServiceId(event.target.value)}>{details.services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>}
        {noServices && <p className="document-empty">This event has no services available.</p>}
        {fields.length > 0 && <>
          <div className="sharing-intro"><strong>Your information, your choice</strong><span>Choose what to share with this event organizer. Required details are clearly marked.</span></div>
          <div className="event-fields">{fields.map((field) => <fieldset className="consent-field" key={field.key}>
            <legend>{field.label}{field.required && <span>Required</span>}{field.sensitive && <span className="sensitive-field-badge">Sensitive</span>}</legend>
            <label className="field-consent"><input type="checkbox" checked={sharedFields.includes(field.key)} onChange={(event) => setSharedFields((current) => event.target.checked ? [...current, field.key] : current.filter((key) => key !== field.key))} /><span>Share this response with the organizer</span></label>
            <label className="event-response">Your response<input type={field.type === 'email' ? 'email' : field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'phone' ? 'tel' : 'text'} value={values[field.key] || ''} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} /></label>
          </fieldset>)}</div>
        </>}
        {missingRequiredFields && <p className="sharing-notice">To continue, share and complete each required detail. Optional details remain your choice.</p>}
        {message && <p className="organization-message">{message}</p>}
        {details.event.mode === 'attendance' && <p className="check-in-explainer">Your next check-in changes your state between checked in and checked out.</p>}
        {details.event.mode === 'ticketed' && <p className="check-in-explainer">Payment will be added later. For now, reserve your entry ticket.</p>}
        {!noServices && <button className="primary-button" disabled={missingRequiredFields} onClick={submit} type="button">{actionLabel}</button>}
      </div>
    </section>
  )
}

function RegistrationWorkspace({ registrations, message }) {
  return <section className="organization-workspace"><div className="section-heading"><div><span className="eyebrow">Your activity</span><h2>My registrations</h2></div></div>{message && <p className="inline-error" role="alert">{message}</p>}{registrations.length === 0 && !message ? <div className="empty-state card"><h3>No registrations yet</h3><p>Join an event queue to see your ticket here.</p></div> : <div className="registration-list">{registrations.map((ticket) => <div className="card registration-row" key={ticket.id}><div><strong>{ticket.events?.title || 'Event registration'}</strong><span>{ticket.services?.name || 'Service'} · #{ticket.number}</span></div><span className="status-pill">{ticket.status}</span></div>)}</div>}</section>
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Date to be announced'
}

function OrganizationWorkspace({ organizations, activeOrganization, organizationMembers, membersMessage, operationsMessage, onTransferOwnership, form, message, onChange, onSubmit, onSubmitVerification, inviteForm, inviteMessage, onInviteChange, onInvite, acceptInvitationMessage, onAcceptInvitation, eventForm, eventMessage, createdEventShare, onEventChange, onEventSubmit, operations, onCallNext, onTicketAction }) {
  const [invitationToken, setInvitationToken] = useState('')
  const [nextOwnerUserId, setNextOwnerUserId] = useState('')
  const manageableOrganizations = organizations.filter((membership) => ['owner', 'admin'].includes(membership.role))
  const eligibleOwners = organizationMembers.filter((member) => member.role !== 'owner')
  return (
    <section className="organization-workspace">
      <div className="section-heading"><div><span className="eyebrow">Organization workspace</span><h2>Manage your teams</h2></div></div>{operationsMessage && <p className="inline-error" role="alert">{operationsMessage}</p>}
      <div className="organization-grid">
        <form className="card organization-form" onSubmit={onSubmit}>
          <h3>Create an organization</h3>{membersMessage && <p className="inline-error" role="alert">{membersMessage}</p>}
          <p>Build a trusted organization profile before inviting staff or publishing events.</p>
          <label>Organization name<input value={form.name} onChange={(event) => onChange({ ...form, name: event.target.value })} required /></label>
          <label>Legal name<input value={form.legal_name} onChange={(event) => onChange({ ...form, legal_name: event.target.value })} placeholder="Registered organization name" /></label>
          <div className="form-two-col"><label>Organization type<select value={form.organization_type} onChange={(event) => onChange({ ...form, organization_type: event.target.value })}><option value="business">Business</option><option value="government">Government</option><option value="education">School / university</option><option value="healthcare">Hospital / clinic</option><option value="ngo">NGO / community group</option><option value="event_organizer">Event organizer</option></select></label><label>Country<input value={form.country} onChange={(event) => onChange({ ...form, country: event.target.value })} required /></label></div>
          <label>Workspace slug<input value={form.slug} onChange={(event) => onChange({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} placeholder="your-organization" required /></label>
          <div className="form-two-col"><label>Public email<input type="email" value={form.public_email} onChange={(event) => onChange({ ...form, public_email: event.target.value })} /></label><label>Public phone<input type="tel" value={form.public_phone} onChange={(event) => onChange({ ...form, public_phone: event.target.value })} /></label></div>
          <label>Website<input type="url" value={form.website_url} onChange={(event) => onChange({ ...form, website_url: event.target.value })} placeholder="https://example.org" /></label>
          <label>Organization description<textarea value={form.description} onChange={(event) => onChange({ ...form, description: event.target.value })} placeholder="What does your organization do?" rows="3" /></label>
          {message && <p className="organization-message">{message}</p>}
          <button className="primary-button" type="submit">Create workspace</button>
        </form>
        <div className="card organization-list"><h3>Your organizations</h3>{organizations.length === 0 && <p className="document-empty">No organizations yet.</p>}{organizations.map((membership) => <div className="organization-row" key={membership.organization_id}><div><strong>{membership.organizations?.name}</strong><span>{membership.organizations?.slug}</span><small>{membership.organizations?.verification_status || 'unverified'} · {membership.organizations?.profile_status || 'incomplete'}</small></div><div className="organization-row-actions"><span className="status-pill">{membership.role}</span>{['owner', 'admin'].includes(membership.role) && membership.organizations?.verification_status !== 'submitted' && membership.organizations?.verification_status !== 'verified' && <button className="outline-button" onClick={() => onSubmitVerification(membership.organization_id)} type="button">Submit verification</button>}</div></div>)}</div>
      </div>
      <form className="card organization-form" onSubmit={(event) => { event.preventDefault(); onAcceptInvitation(invitationToken.trim()) }}>
        <span className="eyebrow">Join a team</span><h3>Accept an invitation</h3>
        <p>Enter the one-time token shared by your organization administrator.</p>
        <label>Invitation token<input value={invitationToken} onChange={(event) => setInvitationToken(event.target.value)} required /></label>
        {acceptInvitationMessage && <p className="organization-message">{acceptInvitationMessage}</p>}
        <button className="outline-button" type="submit">Accept invitation</button>
      </form>
      {activeOrganization?.role === 'owner' && <div className="card organization-form">
        <span className="eyebrow">Ownership</span><h3>Transfer organization ownership</h3>
        <p>You will become an administrator after the transfer. Ownership can only be transferred to an existing member.</p>
        {eligibleOwners.length === 0
          ? <p className="document-empty">Invite or add another member before transferring ownership.</p>
          : <><label>New owner<select value={nextOwnerUserId} onChange={(event) => setNextOwnerUserId(event.target.value)}><option value="">Select a member</option>{eligibleOwners.map((member) => <option key={member.user_id} value={member.user_id}>{member.user_id} · {member.role}</option>)}</select></label><button className="outline-button" disabled={!nextOwnerUserId} onClick={() => onTransferOwnership(nextOwnerUserId)} type="button">Transfer ownership</button></>}
      </div>}
      {organizations.length > 0 && manageableOrganizations.length === 0 && <div className="card organization-list"><h3>Team access</h3><p>You can help operate your team’s queues. Organization owners and administrators manage event settings and invite team members.</p></div>}
      {manageableOrganizations.length > 0 && <form className="card organization-form" onSubmit={onInvite}><span className="eyebrow">Team access</span><h3>Invite a team member</h3><div className="form-two-col"><label>Organization<select value={inviteForm.organization_id} onChange={(event) => onInviteChange({ ...inviteForm, organization_id: event.target.value })} required><option value="">Select organization</option>{manageableOrganizations.map((membership) => <option key={membership.organization_id} value={membership.organization_id}>{membership.organizations?.name}</option>)}</select></label><label>Role<select value={inviteForm.role} onChange={(event) => onInviteChange({ ...inviteForm, role: event.target.value })}><option value="staff">Staff operator</option><option value="admin">Administrator</option></select></label></div><div className="form-two-col"><label>Email address<input type="email" value={inviteForm.email} onChange={(event) => onInviteChange({ ...inviteForm, email: event.target.value })} /></label><label>Phone number<input type="tel" value={inviteForm.phone} onChange={(event) => onInviteChange({ ...inviteForm, phone: event.target.value })} /></label></div><p className="field-hint">Provide the email or phone number linked to the invitee’s FlowPass account.</p>{inviteMessage && <p className="organization-message">{inviteMessage}</p>}<button className="primary-button" type="submit">Create invitation</button></form>}
      {manageableOrganizations.length > 0 && <>
        <form className="card organization-form event-create-form" onSubmit={onEventSubmit}><span className="eyebrow">Event builder</span><h3>Create an event</h3><p>Set the event experience and rules, then choose which details attendees may share.</p><label>Organization<select value={eventForm.organization_id} onChange={(event) => onEventChange({ ...eventForm, organization_id: event.target.value })} required><option value="">Select organization</option>{manageableOrganizations.map((membership) => <option key={membership.organization_id} value={membership.organization_id}>{membership.organizations?.name}</option>)}</select></label><div className="form-two-col"><label>Event title<input value={eventForm.title} onChange={(event) => onEventChange({ ...eventForm, title: event.target.value })} required /></label><label>Event type<select value={eventForm.event_type} onChange={(event) => onEventChange({ ...eventForm, event_type: event.target.value })}><option value="general">General event</option><option value="graduation">Graduation ceremony</option><option value="conference">Conference</option><option value="appointment">Appointments</option><option value="community">Community day</option></select></label></div><div className="form-two-col"><label>Start date and time<input type="datetime-local" value={eventForm.starts_at} onChange={(event) => onEventChange({ ...eventForm, starts_at: event.target.value })} /></label><label>Venue<input value={eventForm.venue} onChange={(event) => onEventChange({ ...eventForm, venue: event.target.value })} placeholder="Main hall, Nairobi" /></label></div><label>Event slug<input value={eventForm.slug} onChange={(event) => onEventChange({ ...eventForm, slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} placeholder="community-health-day" required /></label><label>Description<textarea value={eventForm.description} onChange={(event) => onEventChange({ ...eventForm, description: event.target.value })} placeholder="Tell attendees what to expect and what they should bring." rows="3" /></label><div className="form-two-col"><label>Registration mode<select value={eventForm.mode} onChange={(event) => onEventChange({ ...eventForm, mode: event.target.value })}><option value="queue">Queue</option><option value="attendance">Attendance</option><option value="ticketed">Ticketed</option></select></label><label className="file-picker">Program / agenda <span className="field-hint">PDF, max 10 MB</span><input type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" onChange={(event) => onEventChange({ ...eventForm, program: event.target.files?.[0] || null })} />{eventForm.program && <small>{eventForm.program.name}</small>}</label></div><div className="field-builder"><div className="builder-heading"><div><span className="eyebrow">Consent fields</span><h4>What should attendees share?</h4></div><button className="outline-button" type="button" onClick={() => onEventChange({ ...eventForm, fields: [...(eventForm.fields || []), { key: 'field_' + (eventForm.fields?.length + 1), label: 'New field', type: 'text', required: false, sensitive: false, sort_order: eventForm.fields?.length || 0 }] })}>+ Add field</button></div>{(eventForm.fields || []).map((field, index) => <div className="builder-row" key={field.key + index}><input value={field.label} onChange={(event) => onEventChange({ ...eventForm, fields: eventForm.fields.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value, key: event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field_' + (index + 1) } : item) })} aria-label="Field label" /><select value={field.type} onChange={(event) => onEventChange({ ...eventForm, fields: eventForm.fields.map((item, itemIndex) => itemIndex === index ? { ...item, type: event.target.value } : item) })}><option value="text">Text</option><option value="phone">Phone</option><option value="email">Email</option><option value="number">Number</option><option value="date">Date</option></select><label className="check-label"><input type="checkbox" checked={field.required} onChange={(event) => onEventChange({ ...eventForm, fields: eventForm.fields.map((item, itemIndex) => itemIndex === index ? { ...item, required: event.target.checked } : item) })} /> Required</label>{eventForm.fields.length > 1 && <button className="delete-button" type="button" onClick={() => onEventChange({ ...eventForm, fields: eventForm.fields.filter((_, itemIndex) => itemIndex !== index).map((item, itemIndex) => ({ ...item, sort_order: itemIndex })) })}>Remove</button>}</div>)}</div>{eventMessage && <p className="organization-message">{eventMessage}</p>}<button className="primary-button" type="submit">Create and publish event</button></form>
        {createdEventShare && <div className="card event-share-card"><span className="eyebrow">Ready to share</span><h3>{createdEventShare.title}</h3><p>Attendees can scan this QR code or open the link to register.</p><img className="event-qr" src={'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' + encodeURIComponent(createdEventShare.registrationUrl)} alt="Event registration QR code" /><label>Registration link<input readOnly value={createdEventShare.registrationUrl} onFocus={(event) => event.target.select()} /></label><div className="share-actions"><a className="outline-button" href={'https://api.qrserver.com/v1/create-qr-code/?size=800x800&data=' + encodeURIComponent(createdEventShare.registrationUrl)} download={createdEventShare.slug + '-qr.png'}>Download QR</a><button className="outline-button" type="button" onClick={() => window.print()}>Print QR</button></div>{createdEventShare.programUrl && <a className="outline-button" href={createdEventShare.programUrl} target="_blank" rel="noreferrer">View uploaded program ↗</a>}</div>}
      </>}
      {operations?.events?.length > 0 && <section className="card operations-panel"><div className="builder-heading"><div><span className="eyebrow">Live operations</span><h3>Keep the room moving</h3></div><span className="status-pill">Live</span></div>{operations.events.map((item) => <div className="operations-event" key={item.event.id}><div className="operations-event-heading"><div><strong>{item.event.title}</strong><span>{item.event.mode} · {item.tickets.length} active tickets · {item.check_ins.filter((checkIn) => checkIn.type === 'in').length} currently in</span></div>{item.event.mode === 'queue' && item.services[0] && <button className="primary-button compact-button" type="button" onClick={() => onCallNext(item.event.id, item.services[0].id)}>Call next</button>}</div>{item.tickets.length > 0 && <div className="operations-ticket-list">{item.tickets.map((ticket) => <div className="operations-ticket" key={ticket.id}><span className="ticket-number">{ticket.services?.prefix || 'FP'}-{ticket.number}</span><span className="status-pill">{ticket.status}</span><div className="ticket-actions">{ticket.status === 'called' && <button className="text-button" type="button" onClick={() => onTicketAction(ticket.id, 'served')}>Served</button>}{ticket.status === 'called' && <button className="text-button danger-text" type="button" onClick={() => onTicketAction(ticket.id, 'no_show')}>No-show</button>}</div></div>)}</div>}</div>)}</section>}
    </section>
  )
}

function LandingPage({ onGetStarted, onSignIn, alert }) {
  return (
    <main className="landing-page"><BackendAlert alert={alert} />
      <nav className="landing-nav" aria-label="Main navigation">
        <div className="brand landing-brand"><span className="brand-mark">F</span><span>FlowPass</span></div>
        <div className="landing-links"><a href="#how-it-works">How it works</a><a href="#privacy">Privacy first</a><button className="nav-signin" onClick={onSignIn} type="button">Sign in</button><button className="primary-button nav-cta" onClick={() => onGetStarted('visitor')} type="button">Attend an event <span>→</span></button></div>
      </nav>

      <section className="landing-hero">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="kicker-dot" /> A calmer way to get things done</div>
          <h1>Move through life<br /><em>with less waiting.</em></h1>
          <p className="hero-lede">One secure profile for events, services, appointments, and every check-in in between. Share only what you choose, when you choose.</p>
          <div className="hero-actions"><button className="primary-button hero-cta" onClick={() => onGetStarted('visitor')} type="button">Join as a visitor <span>↗</span></button><button className="watch-link" onClick={() => document.getElementById('role-paths')?.scrollIntoView({ behavior: 'smooth' })} type="button">Organizing an event? <span>→</span></button></div>
          <div className="hero-proof"><div className="proof-avatars"><span>AM</span><span>JK</span><span>+2k</span></div><div><strong>Built for real life</strong><small>Simple, private, and ready when you are.</small></div></div>
        </div>
        <div className="hero-visual" aria-label="FlowPass dashboard preview">
          <div className="orb orb-one" /><div className="orb orb-two" />
          <div className="dashboard-preview">
            <div className="preview-top"><span className="preview-logo"><span className="brand-mark">F</span> FlowPass</span><span className="preview-menu">•••</span></div>
            <div className="preview-greeting"><small>YOUR PERSONAL PASS</small><h2>Good morning, Alex.</h2><p>Everything you need, right where you need it.</p></div>
            <div className="preview-progress"><div><span>Profile completion</span><strong>80%</strong></div><div className="mini-track"><i /></div></div>
            <div className="preview-cards"><div className="mini-card lilac"><span className="mini-symbol">✦</span><strong>Upcoming</strong><small>2 registrations</small></div><div className="mini-card sand"><span className="mini-symbol">◌</span><strong>Private</strong><small>Your data stays yours</small></div></div>
          </div>
          <div className="floating-note note-top"><span className="note-icon">✓</span><div><strong>Profile ready</strong><small>You're all set to go</small></div></div>
          <div className="floating-note note-bottom"><span className="note-icon purple-note">⌁</span><div><strong>Queue joined</strong><small>Community Health Day</small></div></div>
        </div>
      </section>

      <section className="role-paths" id="role-paths" aria-label="Choose how to use FlowPass">
        <article className="role-path-card">
          <span className="eyebrow">For attendees</span><h2>Going to an event?</h2>
          <p>Find an event, check in, join a service queue, and keep track of your registrations.</p>
          <button className="primary-button" onClick={() => onGetStarted('visitor')} type="button">Continue as a visitor <span>→</span></button>
        </article>
        <article className="role-path-card organizer-path">
          <span className="eyebrow">For event teams</span><h2>Running an event?</h2>
          <p>Create an organization, publish events, share registration links, and manage your team.</p>
          <button className="primary-button" onClick={() => onGetStarted('organizer')} type="button">Create an organizer account <span>→</span></button>
        </article>
      </section>

      <section className="trust-strip"><span>Designed for the moments that matter</span><div><b>Events</b><b>Services</b><b>Appointments</b><b>Communities</b></div></section>
      <section className="how-section" id="how-it-works"><div className="section-intro"><span className="eyebrow">How it works</span><h2>Your life, <em>in flow.</em></h2><p>From first sign-up to final check-in, everything feels clear, secure, and human.</p></div><div className="steps"><div className="step-card"><span>01</span><h3>Create once</h3><p>Set up one profile and keep your information ready for the next opportunity.</p></div><div className="step-card featured-step"><span>02</span><h3>Share with purpose</h3><p>You choose what to share, with whom, and for how long. Nothing more.</p></div><div className="step-card"><span>03</span><h3>Keep moving</h3><p>Scan, join, and track your registrations without repeating yourself.</p></div></div></section>
      <section className="privacy-banner" id="privacy"><div className="privacy-seal">✦</div><div><span className="eyebrow">Privacy, by design</span><h2>Your information belongs to you.</h2><p>Private by default. Encrypted where it matters. Shared only when you say so.</p></div><button className="outline-button light-outline" onClick={() => onGetStarted('visitor')} type="button">Join as a visitor <span>→</span></button></section>
      <footer className="landing-footer"><div className="brand"><span className="brand-mark">F</span><span>FlowPass</span></div><span>© 2026 FlowPass. A better way forward.</span></footer>
    </main>
  )
}

function AuthScreen({ mode, form, message, loading, otpSent, onChange, onSubmit, onModeChange, onBack, configured, signupType, onSignupTypeChange, alert }) {
  const [passwordVisible, setPasswordVisible] = useState(false)
  const isPhone = mode === 'phone'
  const isSignIn = mode === 'sign-in'
  const authRoleLabel = isPhone ? 'Visitor access' : isSignIn ? 'Secure account access' : `${signupType === 'organizer' ? 'Organizer' : 'Visitor'} account`
  const accountDescription = signupType === 'organizer'
    ? 'Create an organization, publish events, and manage your event team.'
    : 'Find events, check in, join service queues, and track your registrations.'
  const isVisitorFlow = isPhone || (!isSignIn && signupType === 'visitor')
  if (!configured) return <main className="auth-screen"><div className="auth-panel">{onBack && <button className="auth-back" onClick={onBack} type="button">Back to home</button>}<div className="brand auth-brand"><span className="brand-mark">F</span><span>FlowPass</span></div><span className="eyebrow">Setup required</span><h1>Connect your account.</h1><p className="auth-copy">Authentication is not configured yet, so no demo user is shown. Add the Supabase values to the frontend environment and restart the app.</p><div className="auth-message">Set <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>, and <code>VITE_API_URL</code>.</div></div><div className="auth-aside"><span className="eyebrow light">FlowPass</span><h2>One profile.<br />Every check-in.</h2><p>Visitors can join with a phone code. Organizers get the full workspace.</p></div></main>
  return (
    <main className="auth-screen">
      <BackendAlert alert={alert} />
      <div className="auth-panel">
        {onBack && <button className="auth-back" onClick={onBack} type="button">Back to home</button>}
        <div className="brand auth-brand"><span className="brand-mark">F</span><span>FlowPass</span></div>
        <span className="eyebrow">{authRoleLabel}</span>
        <h1>{isPhone ? (otpSent ? 'Enter your code.' : 'Join in seconds.') : (isSignIn ? 'Welcome back.' : `Create your ${signupType} account.`)}</h1>
        <p className="auth-copy">{isPhone ? (otpSent ? `We sent a one-time code to ${form.phone}.` : 'Use your phone number to attend events, join service queues, or retrieve your registrations. No password required.') : (isSignIn ? 'Sign in with the email linked to your account. FlowPass will open your visitor or organizer workspace automatically.' : accountDescription)}</p>
        <form onSubmit={onSubmit}>
          {isPhone && !otpSent && <label>Phone number<input type="tel" value={form.phone} onChange={(event) => onChange({ ...form, phone: event.target.value })} placeholder="+254 700 000 000" autoComplete="tel" required /></label>}
          {isPhone && !otpSent && <label className="optional-label">Your name <span>(optional)</span><input type="text" value={form.full_name} onChange={(event) => onChange({ ...form, full_name: event.target.value })} autoComplete="name" /></label>}
          {isPhone && otpSent && <label>One-time code<input inputMode="numeric" autoFocus value={form.otp} onChange={(event) => onChange({ ...form, otp: event.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="000000" autoComplete="one-time-code" required /></label>}
          {!isPhone && !isSignIn && <><label>Full name<input type="text" value={form.full_name} onChange={(event) => onChange({ ...form, full_name: event.target.value })} autoComplete="name" required /></label><div className="account-type-choice" role="group" aria-label="Account type"><button className={signupType === 'visitor' ? 'selected' : ''} onClick={() => onSignupTypeChange('visitor')} type="button"><strong>Visitor</strong><span>Join events and manage registrations.</span></button><button className={signupType === 'organizer' ? 'selected' : ''} onClick={() => onSignupTypeChange('organizer')} type="button"><strong>Organizer</strong><span>Create organizations and events.</span></button></div></>}
          {!isPhone && <><label>Email address<input type="email" value={form.email} onChange={(event) => onChange({ ...form, email: event.target.value })} autoComplete="email" required /></label><label>Password<div className="password-field"><input type={passwordVisible ? 'text' : 'password'} value={form.password} onChange={(event) => onChange({ ...form, password: event.target.value })} minLength="8" autoComplete={isSignIn ? 'current-password' : 'new-password'} required /><button className="password-toggle" type="button" onClick={() => setPasswordVisible((visible) => !visible)} aria-label={passwordVisible ? 'Hide password' : 'Show password'}>{passwordVisible ? 'Hide' : 'Show'}</button></div></label></>}
          {message && <p className="auth-message">{message}</p>}
          <button className="primary-button full-width" disabled={loading} type="submit">{loading ? 'Please wait...' : isPhone ? (otpSent ? 'Verify and continue' : 'Send me a code') : isSignIn ? 'Sign in' : `Create ${signupType} account`}</button>
        </form>
        <div className="auth-trust" aria-label="Security assurances"><span><b>✓</b> Private by default</span><span><b>✓</b> Secure verification</span></div>
        {isPhone && otpSent && <button className="auth-toggle" onClick={() => onModeChange('phone')} type="button">Use a different phone number</button>}
        {isPhone && !otpSent && <button className="auth-toggle" onClick={() => onModeChange('sign-in')} type="button">Use email and password instead</button>}
        {!isPhone && <button className="auth-toggle" onClick={() => onModeChange(isSignIn ? 'sign-up' : 'sign-in')} type="button">{isSignIn ? 'New to FlowPass? Create an account' : 'Already have an account? Sign in'}</button>}
        {!isPhone && <button className="auth-toggle secondary-toggle" onClick={() => onModeChange('phone')} type="button">Join as a visitor with phone code</button>}
      </div>
      <div className="auth-aside"><div className="auth-aside-orbit" /><span className="eyebrow light">FlowPass / Secure access</span><h2>{isVisitorFlow ? <>Get your place.<br /><em>Keep moving.</em></> : <>Run better<br /><em>check-ins.</em></>}</h2><p>{isVisitorFlow ? 'Fast access for attendees: check in, join a service queue, and keep your registrations together.' : 'One secure workspace for organizations, events, services, and staff.'}</p><div className="auth-aside-points"><span><b>01</b><strong>{isVisitorFlow ? 'Attend with ease' : 'Create your workspace'}</strong><small>{isVisitorFlow ? 'Find an event and manage your place.' : 'Publish events for your community.'}</small></span><span><b>02</b><strong>{isVisitorFlow ? 'Share with purpose' : 'Coordinate your team'}</strong><small>{isVisitorFlow ? 'You choose what information to share.' : 'Manage registrations and check-ins.'}</small></span></div></div>
    </main>
  )
}

// Legacy email UI retained temporarily for rollback while the passwordless path is tested.
// eslint-disable-next-line no-unused-vars
function LegacyAuthScreen({ mode, form, message, loading, onChange, onSubmit, onModeChange, onBack, configured, signupType, onSignupTypeChange }) {
  const isSignIn = mode === 'sign-in'
  if (!configured) return <main className="auth-screen"><div className="auth-panel"><div className="brand auth-brand"><span className="brand-mark">F</span><span>FlowPass</span></div><span className="eyebrow">Setup required</span><h1>Connect your account.</h1><p className="auth-copy">Authentication is not configured yet, so no demo user is shown. Add the Supabase values to the frontend environment and restart the app.</p><div className="auth-message">Set <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>, and <code>VITE_API_URL</code>.</div></div><div className="auth-aside"><span className="eyebrow light">FlowPass</span><h2>One profile.<br />Every check-in.</h2><p>Users create a profile, scan an event QR code, review the event details, and join the right service queue.</p></div></main>
  return (
    <main className="auth-screen">
      <div className="auth-panel">
        {onBack && <button className="auth-back" onClick={onBack} type="button">← Back to home</button>}
        <div className="brand auth-brand"><span className="brand-mark">F</span><span>FlowPass</span></div>
        <span className="eyebrow">Your digital access pass</span>
        <h1>{isSignIn ? 'Welcome back.' : 'Create your account.'}</h1>
        <p className="auth-copy">{isSignIn ? 'One secure profile for events, services, appointments, and everything in between.' : 'Choose how you will use FlowPass. Visitors join events; organizers create events for their communities.'}</p>
        <form onSubmit={onSubmit}>
          {!isSignIn && <>
            <label>Full name<input type="text" value={form.full_name} onChange={(event) => onChange({ ...form, full_name: event.target.value })} autoComplete="name" required /></label>
            <div className="account-type-choice" role="group" aria-label="Account type">
            <button className={signupType === 'visitor' ? 'selected' : ''} onClick={() => onSignupTypeChange('visitor')} type="button"><strong>Visitor</strong><span>Join events and manage registrations.</span></button>
            <button className={signupType === 'organizer' ? 'selected' : ''} onClick={() => onSignupTypeChange('organizer')} type="button"><strong>Organizer</strong><span>Create organizations and events.</span></button>
            </div>
          </>}
          <label>Email address<input type="email" value={form.email} onChange={(event) => onChange({ ...form, email: event.target.value })} required /></label>
          <label>Password<input type="password" value={form.password} onChange={(event) => onChange({ ...form, password: event.target.value })} minLength="8" required /></label>
          {message && <p className="auth-message">{message}</p>}
          <button className="primary-button full-width" disabled={loading} type="submit">{loading ? 'Please wait…' : isSignIn ? 'Sign in' : 'Create account'}</button>
        </form>
        <button className="auth-toggle" onClick={() => onModeChange(isSignIn ? 'sign-up' : 'sign-in')} type="button">{isSignIn ? 'New to FlowPass? Create an account' : 'Already have an account? Sign in'}</button>
      </div>
      <div className="auth-aside"><span className="eyebrow light">FlowPass</span><h2>Move through life<br />with less waiting.</h2><p>Your information stays yours. Share only what each organization needs, when you choose.</p></div>
    </main>
  )
}

export default App
