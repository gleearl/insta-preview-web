import { useState, useCallback, useEffect, useRef } from 'react'

type PostKind = 'draft' | 'posted'
type AccountKind = 'online' | 'offline'
type GridItem = { id: string; uri: string; kind: PostKind; timestamp?: string }
type Account = { id: string; username: string; kind: AccountKind; token?: string }

// ── Storage ──────────────────────────────────────────────────────────────────

const ACCOUNTS_KEY = 'ig_accounts'
const ACTIVE_KEY = 'ig_active_id'
const DRAFTS_KEY = 'ig_drafts'
const POSTED_OFFLINE_KEY = 'ig_posted_offline'

function loadAccounts(): Account[] {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? '[]') }
  catch { return [] }
}

function saveAccounts(accounts: Account[]) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
}

function loadActiveId(): string | null {
  return localStorage.getItem(ACTIVE_KEY)
}

function saveActiveId(id: string | null) {
  if (id) localStorage.setItem(ACTIVE_KEY, id)
  else localStorage.removeItem(ACTIVE_KEY)
}

function loadGrids(key: string): Record<string, GridItem[]> {
  try { return JSON.parse(localStorage.getItem(key) ?? '{}') }
  catch { return {} }
}

function saveGrids(key: string, data: Record<string, GridItem[]>) {
  try { localStorage.setItem(key, JSON.stringify(data)) }
  catch { alert('Storage full — some images could not be saved.') }
}

// ── Instagram API ─────────────────────────────────────────────────────────────

async function fetchIGUser(token: string): Promise<{ id: string; username: string }> {
  const res = await fetch(`https://graph.instagram.com/me?fields=id,username&access_token=${token}`)
  const data = await res.json()
  if (data.error) throw new Error(data.error.message)
  return data
}

async function fetchIGPosts(token: string): Promise<GridItem[]> {
  const res = await fetch(
    `https://graph.instagram.com/me/media?fields=id,media_url,thumbnail_url,media_type,media_product_type,timestamp&limit=32&access_token=${token}`
  )
  const data = await res.json()
  if (data.error) throw new Error(data.error.message)
  return (data.data as any[])
    .filter(p => p.media_product_type !== 'REELS' && (p.thumbnail_url || p.media_url))
    .map(p => ({
      id: p.id,
      uri: p.media_type === 'VIDEO' ? p.thumbnail_url : p.media_url,
      kind: 'posted' as PostKind,
      timestamp: p.timestamp,
    }))
    .filter(p => !!p.uri)
}

// ── Image picker ──────────────────────────────────────────────────────────────

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function pickImages(): Promise<string[]> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = true
    input.onchange = () => Promise.all(Array.from(input.files ?? []).map(fileToDataUrl)).then(resolve)
    input.oncancel = () => resolve([])
    input.click()
  })
}

// ── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draftsByAccount, setDraftsByAccount] = useState<Record<string, GridItem[]>>({})
  const [postedByAccount, setPostedByAccount] = useState<Record<string, GridItem[]>>({})
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set())
  const [fetchedAt, setFetchedAt] = useState(0)
  const [viewingItem, setViewingItem] = useState<GridItem | null>(null)
  const [loading, setLoading] = useState(false)
  const [showSwitcher, setShowSwitcher] = useState(false)
  const [showModeSelect, setShowModeSelect] = useState(false)
  const [showOnlineSetup, setShowOnlineSetup] = useState(false)
  const [showOfflineSetup, setShowOfflineSetup] = useState(false)
  const [tokenInput, setTokenInput] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState(-1)

  const addMenuRef = useRef<HTMLDivElement>(null)

  const activeAccount = accounts.find(a => a.id === activeId) ?? null
  const isOffline = activeAccount?.kind === 'offline'
  const drafts: GridItem[] = activeId ? (draftsByAccount[activeId] ?? []) : []
  const posted: GridItem[] = activeId ? (postedByAccount[activeId] ?? []) : []
  const allItems: GridItem[] = [...drafts, ...posted]

  useEffect(() => {
    const saved = loadAccounts()
    if (saved.length > 0) {
      setAccounts(saved)
      const storedId = loadActiveId()
      const restoredId = saved.find(a => a.id === storedId)?.id ?? saved[0].id
      setActiveId(restoredId)
      setDraftsByAccount(loadGrids(DRAFTS_KEY))
      setPostedByAccount(loadGrids(POSTED_OFFLINE_KEY))
      saved.filter(a => a.kind === 'online' && a.token).forEach(a => fetchPostsForAccount(a))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { saveActiveId(activeId) }, [activeId])

  useEffect(() => { saveGrids(DRAFTS_KEY, draftsByAccount) }, [draftsByAccount])

  useEffect(() => {
    const offlineIds = new Set(accounts.filter(a => a.kind === 'offline').map(a => a.id))
    const offlinePosted = Object.fromEntries(
      Object.entries(postedByAccount).filter(([id]) => offlineIds.has(id))
    )
    saveGrids(POSTED_OFFLINE_KEY, offlinePosted)
  }, [postedByAccount, accounts])

  useEffect(() => {
    if (!showAddMenu) return
    const handler = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) setShowAddMenu(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showAddMenu])

  const fetchPostsForAccount = useCallback(async (account: Account, silent = false) => {
    if (!account.token) return
    if (!silent) setLoading(true)
    try {
      const posts = await fetchIGPosts(account.token)
      setPostedByAccount(prev => ({ ...prev, [account.id]: posts }))
      setFailedIds(new Set())
      setFetchedAt(Date.now())
    } catch (e: any) {
      alert(`Error (${account.username}): ${e.message ?? 'Could not fetch posts.'}`)
    } finally {
      setLoading(false)
    }
  }, [])

  const onRefresh = useCallback(() => {
    if (!activeAccount || activeAccount.kind !== 'online') return
    fetchPostsForAccount(activeAccount, true)
  }, [activeAccount, fetchPostsForAccount])

  const connectOnlineAccount = useCallback(async () => {
    const t = tokenInput.trim()
    if (!t) return
    setLoading(true)
    setShowOnlineSetup(false)
    try {
      const user = await fetchIGUser(t)
      if (accounts.find(a => a.id === user.id)) {
        alert(`@${user.username} is already added.`)
        setTokenInput('')
        return
      }
      const newAccount: Account = { id: user.id, username: user.username, kind: 'online', token: t }
      const posts = await fetchIGPosts(t)
      const updated = [...accounts, newAccount]
      saveAccounts(updated)
      setAccounts(updated)
      setActiveId(user.id)
      setPostedByAccount(prev => ({ ...prev, [user.id]: posts }))
      setFetchedAt(Date.now())
      setTokenInput('')
    } catch (e: any) {
      alert(`Connection failed: ${e.message ?? 'Could not connect to Instagram.'}`)
      setShowOnlineSetup(true)
    } finally {
      setLoading(false)
    }
  }, [tokenInput, accounts])

  const createOfflineAccount = useCallback(() => {
    const name = nameInput.trim()
    if (!name) return
    const newAccount: Account = { id: `offline_${Date.now()}`, username: name, kind: 'offline' }
    const updated = [...accounts, newAccount]
    saveAccounts(updated)
    setAccounts(updated)
    setActiveId(newAccount.id)
    setNameInput('')
    setShowOfflineSetup(false)
  }, [nameInput, accounts])

  const removeAccount = useCallback((accountId: string) => {
    const account = accounts.find(a => a.id === accountId)
    if (!window.confirm(`Remove ${account?.username}? This will also clear their drafts and posts.`)) return
    const updated = accounts.filter(a => a.id !== accountId)
    saveAccounts(updated)
    setAccounts(updated)
    setDraftsByAccount(prev => { const n = { ...prev }; delete n[accountId]; return n })
    setPostedByAccount(prev => { const n = { ...prev }; delete n[accountId]; return n })
    setActiveId(updated[0]?.id ?? null)
    setShowSwitcher(false)
  }, [accounts])

  const switchAccount = useCallback((id: string) => {
    setActiveId(id)
    setViewingItem(null)
    setFailedIds(new Set())
    setShowSwitcher(false)
  }, [])

  const pickDrafts = useCallback(async () => {
    if (!activeId) return
    const uris = await pickImages()
    if (!uris.length) return
    const items: GridItem[] = uris.map(uri => ({ id: `draft_${Date.now()}_${Math.random()}`, uri, kind: 'draft' }))
    setDraftsByAccount(prev => ({ ...prev, [activeId]: [...items, ...(prev[activeId] ?? [])] }))
    setShowAddMenu(false)
  }, [activeId])

  const pickPosted = useCallback(async () => {
    if (!activeId) return
    const uris = await pickImages()
    if (!uris.length) return
    const items: GridItem[] = uris.map(uri => ({ id: `posted_${Date.now()}_${Math.random()}`, uri, kind: 'posted' }))
    setPostedByAccount(prev => ({ ...prev, [activeId]: [...(prev[activeId] ?? []), ...items] }))
    setShowAddMenu(false)
  }, [activeId])

  const handleAddClick = useCallback(() => {
    if (!activeId) return
    if (isOffline) setShowAddMenu(v => !v)
    else pickDrafts()
  }, [activeId, isOffline, pickDrafts])

  const removeDraft = useCallback((id: string) => {
    if (!activeId) return
    setDraftsByAccount(prev => ({ ...prev, [activeId]: (prev[activeId] ?? []).filter(d => d.id !== id) }))
    setViewingItem(null)
  }, [activeId])

  const removePostedOffline = useCallback((id: string) => {
    if (!activeId) return
    setPostedByAccount(prev => ({ ...prev, [activeId]: (prev[activeId] ?? []).filter(p => p.id !== id) }))
    setViewingItem(null)
  }, [activeId])

  const moveDraft = useCallback((id: string, dir: -1 | 1) => {
    if (!activeId) return
    setDraftsByAccount(prev => {
      const list = [...(prev[activeId] ?? [])]
      const idx = list.findIndex(d => d.id === id)
      const next = idx + dir
      if (next < 0 || next >= list.length) return prev
      ;[list[idx], list[next]] = [list[next], list[idx]]
      return { ...prev, [activeId]: list }
    })
  }, [activeId])

  const handleDragStart = useCallback((item: GridItem) => {
    if (item.kind !== 'draft') return
    setDragId(item.id)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropIndex(index)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent, targetItem: GridItem) => {
    e.preventDefault()
    if (!dragId || !activeId || targetItem.kind !== 'draft') return
    setDraftsByAccount(prev => {
      const list = [...(prev[activeId] ?? [])]
      const fromIdx = list.findIndex(d => d.id === dragId)
      const toIdx = list.findIndex(d => d.id === targetItem.id)
      if (fromIdx >= 0 && toIdx >= 0) {
        const [removed] = list.splice(fromIdx, 1)
        list.splice(toIdx, 0, removed)
      }
      return { ...prev, [activeId]: list }
    })
    setDragId(null)
    setDropIndex(-1)
  }, [dragId, activeId])

  const handleDragEnd = useCallback(() => {
    setDragId(null)
    setDropIndex(-1)
  }, [])

  return (
    <div className="app-shell">
      <div className="app-container">

        {/* Header */}
        <div className="header">
          <button className="account-pill" onClick={() => setShowSwitcher(true)}>
            <span className="account-handle">
              {activeAccount ? `${isOffline ? '📱' : '📸'} ${activeAccount.username}` : 'Grid Preview'}
            </span>
            <span className="account-chevron">▾</span>
          </button>
          <div className="header-actions">
            {activeAccount?.kind === 'online' && (
              <button className="icon-btn" onClick={onRefresh} disabled={loading}>
                {loading ? '…' : '↻'}
              </button>
            )}
            <div className="add-btn-wrap" ref={addMenuRef}>
              <button className="icon-btn" onClick={handleAddClick}>+</button>
              {showAddMenu && (
                <div className="add-menu">
                  <button className="add-menu-item" onClick={pickDrafts}>Add as Draft</button>
                  <button className="add-menu-item" onClick={pickPosted}>Add as Posted</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="stats-row">
          <span className="stat">{drafts.length} draft{drafts.length !== 1 ? 's' : ''}</span>
          <span className="stat-dot">·</span>
          <span className="stat">{posted.length} posted</span>
          {drafts.length > 0 && (
            <><span className="stat-dot">·</span><span className="stat-hint">drag drafts to reorder</span></>
          )}
        </div>

        {loading && (
          <div className="loading-row">
            <div className="spinner" />
            <span className="loading-text">Fetching posts…</span>
          </div>
        )}

        {/* Grid */}
        {allItems.length === 0 && !loading ? (
          <div className="empty-state">
            <span className="empty-icon">🖼️</span>
            <p className="empty-title">Your grid preview is empty</p>
            <p className="empty-sub">
              {accounts.length === 0
                ? 'Tap your name above to add an account'
                : isOffline
                ? 'Tap + to add posted photos or drafts'
                : 'Tap + to add drafts'}
            </p>
          </div>
        ) : (
          <div className="grid">
            {allItems.map((item, index) => {
              const isDraft = item.kind === 'draft'
              const failed = failedIds.has(item.id)
              const isBeingDragged = item.id === dragId
              const isDropTarget = dragId !== null && dropIndex === index && isDraft && !isBeingDragged
              return (
                <div
                  key={item.id}
                  className={[
                    'cell',
                    isBeingDragged ? 'cell-ghost' : '',
                    isDropTarget ? 'cell-drop-target' : '',
                  ].join(' ')}
                  draggable={isDraft}
                  onDragStart={() => handleDragStart(item)}
                  onDragOver={e => handleDragOver(e, index)}
                  onDrop={e => handleDrop(e, item)}
                  onDragEnd={handleDragEnd}
                  onClick={() => !failed && !dragId && setViewingItem(item)}
                >
                  {failed ? (
                    <div className="failed-cell">
                      <span className="failed-icon">⚠️</span>
                      <span className="failed-text">Expired</span>
                      {!isDraft && (
                        <button className="failed-refresh" onClick={e => { e.stopPropagation(); onRefresh() }}>
                          Refresh
                        </button>
                      )}
                    </div>
                  ) : (
                    <img
                      key={`${item.id}-${item.kind === 'posted' ? fetchedAt : 0}`}
                      src={item.uri}
                      className={`cell-image${isBeingDragged ? ' cell-image-ghost' : ''}`}
                      alt=""
                      draggable={false}
                      onError={() => setFailedIds(prev => new Set(prev).add(item.id))}
                    />
                  )}
                  <span className={`badge ${isDraft ? 'badge-draft' : 'badge-posted'}`}>
                    {isDraft ? 'DRAFT' : 'POSTED'}
                  </span>
                  {isDraft && !isBeingDragged && <span className="drag-handle">⠿</span>}
                </div>
              )
            })}
          </div>
        )}

        {/* Full-screen viewer */}
        {viewingItem && (
          <div className="viewer-backdrop" onClick={() => setViewingItem(null)}>
            <button className="viewer-close" onClick={() => setViewingItem(null)}>✕</button>
            <img
              src={viewingItem.uri}
              className="viewer-image"
              alt=""
              onClick={e => e.stopPropagation()}
            />
            {viewingItem.kind === 'draft' && (
              <div className="viewer-controls" onClick={e => e.stopPropagation()}>
                <button className="viewer-btn" onClick={() => { moveDraft(viewingItem.id, -1); setViewingItem(null) }}>
                  ← Move earlier
                </button>
                <button className="viewer-btn viewer-btn-delete" onClick={() => removeDraft(viewingItem.id)}>
                  Remove
                </button>
                <button className="viewer-btn" onClick={() => { moveDraft(viewingItem.id, 1); setViewingItem(null) }}>
                  Move later →
                </button>
              </div>
            )}
            {viewingItem.kind === 'posted' && isOffline && (
              <div className="viewer-controls" onClick={e => e.stopPropagation()}>
                <button className="viewer-btn viewer-btn-delete viewer-btn-solo" onClick={() => removePostedOffline(viewingItem.id)}>
                  Remove posted photo
                </button>
              </div>
            )}
          </div>
        )}

        {/* Account switcher */}
        {showSwitcher && (
          <div className="modal-backdrop" onClick={() => setShowSwitcher(false)}>
            <div className="modal-sheet" onClick={e => e.stopPropagation()}>
              <h2 className="modal-title">Accounts</h2>
              <div className="account-list">
                {accounts.map(a => (
                  <div key={a.id} className="account-row" onClick={() => switchAccount(a.id)}>
                    <div className="account-avatar">{a.username[0].toUpperCase()}</div>
                    <div className="account-info">
                      <span className="account-row-name">{a.username}</span>
                      <span className="account-row-kind">{a.kind === 'online' ? '📸 Instagram' : '📱 Offline'}</span>
                    </div>
                    {a.id === activeId && <span className="account-check">✓</span>}
                    <button
                      className="account-remove-btn"
                      onClick={e => { e.stopPropagation(); removeAccount(a.id) }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <button className="connect-btn" onClick={() => { setShowSwitcher(false); setShowModeSelect(true) }}>
                + Add Account
              </button>
              <button className="cancel-btn" onClick={() => setShowSwitcher(false)}>Cancel</button>
            </div>
          </div>
        )}

        {/* Mode select */}
        {showModeSelect && (
          <div className="modal-backdrop" onClick={() => setShowModeSelect(false)}>
            <div className="modal-sheet" onClick={e => e.stopPropagation()}>
              <h2 className="modal-title">Add Account</h2>
              <p className="modal-body">How do you want to set up this account?</p>
              <button className="mode-card" onClick={() => { setShowModeSelect(false); setShowOnlineSetup(true) }}>
                <span className="mode-card-icon">📸</span>
                <div>
                  <div className="mode-card-title">Online — Instagram</div>
                  <div className="mode-card-desc">Connect your Instagram account to automatically load your posts.</div>
                </div>
              </button>
              <button className="mode-card" onClick={() => { setShowModeSelect(false); setShowOfflineSetup(true) }}>
                <span className="mode-card-icon">📱</span>
                <div>
                  <div className="mode-card-title">Offline — Manual</div>
                  <div className="mode-card-desc">Pick photos from your device. No Instagram account needed.</div>
                </div>
              </button>
              <button className="cancel-btn" onClick={() => setShowModeSelect(false)}>Cancel</button>
            </div>
          </div>
        )}

        {/* Online setup */}
        {showOnlineSetup && (
          <div className="modal-backdrop" onClick={() => { setShowOnlineSetup(false); setTokenInput('') }}>
            <div className="modal-sheet" onClick={e => e.stopPropagation()}>
              <h2 className="modal-title">Connect Instagram</h2>
              <p className="modal-body">
                Generate an access token at developers.facebook.com → your app → Instagram → API setup with Instagram login.
                <br /><br />
                Your token is stored locally in your browser only, never sent anywhere.
              </p>
              <textarea
                className="token-input"
                placeholder="Paste your access token here"
                value={tokenInput}
                onChange={e => setTokenInput(e.target.value)}
                rows={3}
              />
              <button
                className={`connect-btn${!tokenInput.trim() ? ' connect-btn-disabled' : ''}`}
                onClick={connectOnlineAccount}
                disabled={!tokenInput.trim()}
              >
                Connect
              </button>
              <button className="cancel-btn" onClick={() => { setShowOnlineSetup(false); setTokenInput('') }}>Cancel</button>
            </div>
          </div>
        )}

        {/* Offline setup */}
        {showOfflineSetup && (
          <div className="modal-backdrop" onClick={() => { setShowOfflineSetup(false); setNameInput('') }}>
            <div className="modal-sheet" onClick={e => e.stopPropagation()}>
              <h2 className="modal-title">Offline Account</h2>
              <p className="modal-body">
                Enter a name for this account. You'll manually upload your posted photos and drafts from your device.
              </p>
              <input
                className="token-input"
                placeholder="e.g. My Instagram, Travel Account…"
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && createOfflineAccount()}
              />
              <button
                className={`connect-btn${!nameInput.trim() ? ' connect-btn-disabled' : ''}`}
                onClick={createOfflineAccount}
                disabled={!nameInput.trim()}
              >
                Create
              </button>
              <button className="cancel-btn" onClick={() => { setShowOfflineSetup(false); setNameInput('') }}>Cancel</button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
