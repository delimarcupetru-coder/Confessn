import { useEffect, useRef, useState } from 'react'
import { addMonths, eachDayOfInterval, endOfDay, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, Flag, MessageCircle, MessageSquare, Pencil, Plus, Send, Share2, ShieldBan, Star, Trash2, Users, X } from 'lucide-react'
import { supabase } from './supabase'
import { SaleControls } from './Marketplace'
import { prepareInstagramImage, sharePublicImage } from './share-image'
import type { ProjectRecord } from './App'
import {
  decryptChatMessage,
  decryptChatAttachment,
  encryptChatMessage,
  encryptChatAttachment,
  ensureConversationKey,
  ensureDeviceIdentity,
  unwrapConversationKey,
  getConversationKeyError,
} from './community-e2ee'
import './Community.css'

type Member = { user_id: string; username: string }
type Conversation = { id: string; title: string; is_group: boolean; owner_id: string }
type Message = { id: string; sender_id: string; body: string; is_encrypted: boolean; created_at: string }
export type CommunityPost = {
  id: string; author_id: string; kind: 'art' | 'event'; title: string; description: string;
  image_path: string; created_at: string; starts_at: string | null; ends_at: string | null;
  location: string; online_url: string; event_type: string; timezone: string;
  moderation_status?: 'pending' | 'approved' | 'rejected'; moderation_reason?: string;
  community_members: { username: string } | null
}
type Comment = { id: string; author_id: string; body: string; created_at: string; community_members: { username: string } | null }
type RatingSummary = { vote_count: string; average: number | null; my_score: number | null }
type Report = { id: string; target_user_id: string; post_id: string | null; reason: string; created_at: string }
export type ChatProject = {
  id: string
  name: string
  imageUrl?: string
  description?: string
  size?: string
  style?: string
  color?: string
  kind?: 'personal' | 'publication'
}

const imageUrl = (path: string) => supabase.storage.from('community-media').getPublicUrl(path).data.publicUrl
const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed.'
const guestRatingId = () => {
  const storageKey = 'confessn-community-guest-rating-id'
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (saved) return saved
    const created = crypto.randomUUID()
    window.localStorage.setItem(storageKey, created)
    return created
  } catch {
    return crypto.randomUUID()
  }
}
const safeUrl = (value: string) => { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : '' } catch { return '' } }
const dateTime = (value: string, timeZone?: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone })
const occursOn = (event: CommunityPost, date: Date) => Boolean(event.starts_at && event.ends_at && new Date(event.starts_at) <= endOfDay(date) && new Date(event.ends_at) > startOfDay(date))
const publicationUrl = (post: CommunityPost, platform?: 'facebook' | 'linkedin') => {
  const url = new URL(`/publication/${encodeURIComponent(post.id)}/${platform ? `${platform}/` : ''}`, window.location.origin)
  return url.href
}

function closeOtherShareMenus(current?: HTMLDetailsElement) {
  document.querySelectorAll<HTMLDetailsElement>('details.community-share[open]').forEach(menu => {
    if (menu !== current) menu.open = false
  })
}

function PublicationShare({ post, userId, onChat, onSignIn }: { post: CommunityPost; userId: string | null; onChat: (id: string, project?: ChatProject) => void; onSignIn?: () => void }) {
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [shareImage, setShareImage] = useState<{ path: string; file: File } | null>(null)
  const [imagePreparing, setImagePreparing] = useState(false)
  const imageRequest = useRef(0)
  const url = publicationUrl(post)
  const author = post.community_members?.username ?? 'a Confessn member'
  const shareText = `${post.title} by ${author}`
  const copyLink = async () => {
    setNotice('')
    setError('')
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Public link copied.')
    } catch (issue) {
      setError(errorText(issue))
    }
  }
  const shareWithApps = async () => {
    setNotice('')
    setError('')
    try {
      await navigator.share({ title: post.title, text: shareText, url })
    } catch (issue) {
      if (issue instanceof DOMException && issue.name === 'AbortError') return
      setError(errorText(issue))
    }
  }
  const prepareImage = async () => {
    const request = ++imageRequest.current
    setNotice('')
    setError('')
    setShareImage(null)
    setImagePreparing(true)
    try {
      const file = await prepareInstagramImage(imageUrl(post.image_path), post.title)
      if (request === imageRequest.current) setShareImage({ path: post.image_path, file })
    } catch (issue) {
      if (request === imageRequest.current) setError(errorText(issue))
    } finally {
      if (request === imageRequest.current) setImagePreparing(false)
    }
  }
  const shareForInstagram = () => {
    setNotice('')
    setError('')
    if (!shareImage || shareImage.path !== post.image_path) {
      setError('The image is not ready. Close and reopen Share to try again.')
      return
    }
    try {
      void sharePublicImage(shareImage.file).catch(issue => {
        if (issue instanceof DOMException && issue.name === 'AbortError') return
        setError(errorText(issue))
      })
    } catch (issue) {
      setError(errorText(issue))
    }
  }
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: publicationUrl(post, 'facebook') })}`
  const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url: publicationUrl(post, 'linkedin') })}`
  const threadsUrl = `https://www.threads.net/intent/post?${new URLSearchParams({ text: `${shareText} ${url}` })}`
  const emailUrl = `mailto:?${new URLSearchParams({ subject: post.title, body: `${shareText}\n${url}` })}`
  return <details className="community-share" onToggle={event => {
    if (event.currentTarget.open) {
      if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') void prepareImage()
    } else {
      imageRequest.current++
      setImagePreparing(false)
    }
  }}>
    <summary aria-label={`Share ${post.title}`} onClick={event => {
      const menu = event.currentTarget.parentElement
      if (menu instanceof HTMLDetailsElement && !menu.open) closeOtherShareMenus(menu)
    }}><Share2 size={15} /> Share</summary>
    <div className="community-share-menu" role="group" aria-label={`Share ${post.title}`}>
      <div className="community-share-heading"><strong>Share {post.title}</strong><button type="button" className="community-share-close" aria-label="Close share menu" onClick={event => {
        const menu = event.currentTarget.closest('details.community-share')
        if (menu instanceof HTMLDetailsElement) menu.open = false
      }}><X size={16} /></button></div>
      {typeof navigator.share === 'function' && <button type="button" onClick={() => void shareWithApps()}>Share with apps</button>}
      <button type="button" onClick={() => void copyLink()}>Copy public link</button>
      <a href={facebookUrl} target="_blank" rel="noopener noreferrer">Facebook</a>
      <a href={linkedInUrl} target="_blank" rel="noopener noreferrer">LinkedIn</a>
      <a href={threadsUrl} target="_blank" rel="noopener noreferrer">Threads</a>
      <button type="button" onClick={() => {
        const menu = document.querySelector<HTMLDetailsElement>('details.community-share[open]')
        if (menu) menu.open = false
        if (userId) onChat(post.author_id, { id: post.id, name: post.title, imageUrl: imageUrl(post.image_path), description: post.description, kind: 'publication' })
        else onSignIn?.()
      }}>Chat</button>
      <button type="button" disabled={imagePreparing} onClick={shareImage?.path === post.image_path ? shareForInstagram : () => {
        if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
          setError('Image sharing is not available in this browser. Try a supported mobile browser with Instagram installed.')
        } else {
          void prepareImage()
        }
      }}>{imagePreparing ? 'Preparing Instagram…' : 'Instagram'}</button>
      <span>Instagram depends on device share-sheet support.</span>
      <a href={emailUrl}>Email</a>
      {notice && <span role="status">{notice}</span>}
      {error && <span role="alert" className="community-inline-error">{error}</span>}
    </div>
  </details>
}

export async function uploadCommunityImage(blob: Blob, userId: string) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type) || blob.size > 5 * 1024 * 1024) throw new Error('Choose a JPG, PNG, or WebP image smaller than 5 MB.')
  const path = `${userId}/${crypto.randomUUID()}.${blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg'}`
  const { error } = await supabase.storage.from('community-media').upload(path, blob, { contentType: blob.type })
  fail(error)
  return path
}

function PostRating({ post, userId, compact = false, version = 0, onRated }: { post: CommunityPost; userId: string | null; compact?: boolean; version?: number; onRated?: () => void }) {
  const guestId = useRef(userId ? null : guestRatingId())
  const key = `${post.id}:${userId ?? guestId.current ?? 'guest'}`
  const [snapshot, setSnapshot] = useState<{ key: string; summary: RatingSummary } | null>(null)
  const [pendingVote, setPendingVote] = useState<{ key: string; score: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const identity = useRef(key)
  const requestId = useRef(0)
  const saving = useRef(false)
  identity.current = key
  const readSummary = (data: unknown): RatingSummary => {
    const value = data as Partial<RatingSummary> | null
    if (!value || typeof value.vote_count !== 'string' || !/^\d+$/.test(value.vote_count)
      || (value.average !== null && (typeof value.average !== 'number' || !Number.isFinite(value.average) || value.average < 1 || value.average > 10))
      || (value.my_score !== null && (typeof value.my_score !== 'number' || !Number.isInteger(value.my_score) || value.my_score < 1 || value.my_score > 10))) {
      throw new Error('The rating summary could not be loaded. Please try again.')
    }
    return value as RatingSummary
  }
  useEffect(() => {
    let active = true
    setError('')
    const refresh = async () => {
      if (saving.current || document.visibilityState === 'hidden') return
      const request = ++requestId.current
      try {
        const result = await supabase.rpc('community_rating_summary', { p_post_id: post.id, p_guest_id: userId ? null : guestId.current })
        fail(result.error)
        if (!active || identity.current !== key || request !== requestId.current || saving.current) return
        setSnapshot({ key, summary: readSummary(result.data) })
        setError('')
      } catch (issue) {
        if (active && identity.current === key && request === requestId.current) setError(errorText(issue))
      }
    }
    const update = () => { void refresh() }
    update()
    const timer = window.setInterval(update, 10000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update) }
  }, [post.id, userId, version])
  const summary = snapshot?.key === key ? snapshot.summary : null
  const selectedScore = pendingVote?.key === key ? pendingVote.score : summary?.my_score ?? ''
  const average = summary?.average != null ? summary.average.toFixed(1) : '-'
  const count = summary ? BigInt(summary.vote_count).toLocaleString('en-US') : '...'
  return <div className={compact ? 'community-rating community-rating-compact' : 'community-rating'} data-cun-title="Artwork ratings" data-cun="Select one score from 1 to 10 on another member's artwork. Your saved score remains selected as the average and voter count update.">
    <span className="community-rating-average" title={summary ? `${count} ratings` : 'Loading ratings'} aria-live="polite" aria-atomic="true"><Star size={15} /><strong>{average}</strong><small>({count})</small></span>
    <select aria-label={compact ? `Rate ${post.title}` : 'Your rating'} title={post.author_id === userId ? 'You cannot rate your own post' : 'Rate from 1 to 10'} value={selectedScore} disabled={busy || post.author_id === userId} onChange={event => {
      if (saving.current) return
      const score = Number(event.target.value)
      saving.current = true
      requestId.current += 1
      setPendingVote({ key, score })
      setBusy(true); setError('')
      void (async () => {
        try {
          const result = await supabase.rpc('community_rate_post', { p_post_id: post.id, p_score: score, p_guest_id: userId ? null : guestId.current })
          fail(result.error)
          if (identity.current !== key) return
          setSnapshot({ key, summary: readSummary(result.data) })
          onRated?.()
        } catch (issue) { if (identity.current === key) setError(errorText(issue)) }
        finally { saving.current = false; setPendingVote(null); setBusy(false) }
      })()
    }}><option value="" disabled>Rate</option>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select>
    {error && <span role="alert" className="community-inline-error">{error}</span>}
  </div>
}

function QuickComment({ post, userId, onSignIn }: { post: CommunityPost; userId: string | null; onSignIn: () => void }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  return <details className="community-quick-comment" data-cun-title="Post comments" data-cun="Expand to write a comment directly on the card. Open the post to read comments and remove your own."><summary><MessageSquare size={15} /> Comment</summary>
    {userId ? <form onSubmit={event => { event.preventDefault(); setBusy(true); setError(''); setNotice(''); void (async () => {
      try { const result = await supabase.from('community_comments').insert({ post_id: post.id, author_id: userId, body: body.trim() }); fail(result.error); setBody(''); setNotice('Comment posted.') }
      catch (issue) { setError(errorText(issue)) } finally { setBusy(false) }
    })() }}><textarea aria-label={`Comment on ${post.title}`} required maxLength={2000} value={body} onChange={event => setBody(event.target.value)} /><button type="submit" disabled={busy || !body.trim()} aria-label={`Post comment on ${post.title}`} title="Post comment"><Send size={15} /></button></form> : <button type="button" onClick={onSignIn}>Sign in to comment</button>}
    {notice && <span role="status">{notice}</span>}{error && <span role="alert" className="community-inline-error">{error}</span>}
  </details>
}

function PostEditor({ post, userId, onSaved, onCancel }: { post: CommunityPost; userId: string; onSaved: (post: CommunityPost) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(post.title)
  const [description, setDescription] = useState(post.description)
  const [image, setImage] = useState<File | null>(null)
  const [start, setStart] = useState(post.starts_at ? format(new Date(post.starts_at), "yyyy-MM-dd'T'HH:mm") : '')
  const [end, setEnd] = useState(post.ends_at ? format(new Date(post.ends_at), "yyyy-MM-dd'T'HH:mm") : '')
  const [type, setType] = useState(post.event_type)
  const [location, setLocation] = useState(post.location)
  const [url, setUrl] = useState(post.online_url)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <form className="community-post-editor" aria-label="Edit post" data-cun-title="Edit post" data-cun="Only the publisher can edit this post. Saving preserves its existing ratings and comments." onSubmit={event => {
    event.preventDefault(); setBusy(true); setError('')
    void (async () => {
      let uploaded: string | null = null
      let saved = false
      try {
        const eventFields: Partial<CommunityPost> = {}
        if (post.kind === 'event') {
          const begins = new Date(start), finishes = new Date(end)
          if (!Number.isFinite(begins.getTime()) || !Number.isFinite(finishes.getTime()) || finishes <= begins) throw new Error('The event must end after it starts.')
          if (type !== 'studio' && !safeUrl(url)) throw new Error('Enter a valid HTTPS event link.')
          Object.assign(eventFields, { starts_at: begins.toISOString(), ends_at: finishes.toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, event_type: type, location: type === 'studio' ? location.trim() : '', online_url: type === 'studio' ? '' : safeUrl(url) })
        }
        if (image) uploaded = await uploadCommunityImage(image, userId)
        const result = await supabase.from('community_posts').update({ title: title.trim(), description: description.trim(), image_path: uploaded ?? post.image_path, ...(post.kind === 'art' ? { moderation_status: 'pending', moderation_reason: '' } : {}), ...eventFields }).eq('id', post.id).eq('author_id', userId).select('*,community_members:community_members!community_posts_author_id_fkey(username)').single()
        fail(result.error)
        if (!result.data) throw new Error('The post could not be updated.')
        saved = true
        if (uploaded) await supabase.storage.from('community-media').remove([post.image_path])
        onSaved(result.data as CommunityPost)
      } catch (issue) {
        if (uploaded && !saved) await supabase.storage.from('community-media').remove([uploaded])
        setError(errorText(issue))
      } finally { setBusy(false) }
    })()
  }}>
    <h3>Edit post</h3>
    <label>Title<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
    <label>Description<textarea maxLength={5000} value={description} onChange={event => setDescription(event.target.value)} /></label>
    <label>Replace image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setImage(event.target.files?.[0] ?? null)} /></label>
    {post.kind === 'event' && <>
      <label>Type<select value={type} onChange={event => setType(event.target.value)}><option value="studio">Studio event</option><option value="online">Online event</option><option value="contest">Online contest</option></select></label>
      <p className="community-timezone">{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      <label>Starts<input required type="datetime-local" value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>Ends<input required type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} /></label>
      {type === 'studio' ? <label>Studio / address<input required maxLength={300} value={location} onChange={event => setLocation(event.target.value)} /></label> : <label>Event link<input required type="url" maxLength={1000} value={url} onChange={event => setUrl(event.target.value)} /></label>}
    </>}
    {error && <p role="alert" className="community-error">{error}</p>}
    <div className="community-detail-actions"><button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button><button type="button" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form>
}

export function Community({ userId, open, onClose, onConnect, initialUser, initialProject, projects = [], onPublished, isAdmin = false }: {
  userId: string | null; open: boolean; onClose: () => void; onConnect: () => void;
  initialUser: string | null; initialProject?: ChatProject | null; projects?: ProjectRecord[]; onPublished: () => void; isAdmin?: boolean
}) {
  const [tab, setTab] = useState<'chat' | 'planning'>('chat')
  const [members, setMembers] = useState<Member[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false)
  const [mobileDirectory, setMobileDirectory] = useState<'members' | 'conversations'>('members')
  const [membersOpen, setMembersOpen] = useState(false)
  const [participants, setParticipants] = useState<string[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [decryptedBodies, setDecryptedBodies] = useState<Record<string, string>>({})
  const conversationKeys = useRef(new Map<string, CryptoKey>())
  const [blocks, setBlocks] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [pendingProject, setPendingProject] = useState<ChatProject | null>(null)
  const [projectPickerOpen, setProjectPickerOpen] = useState(false)
  const [projectPickerSource, setProjectPickerSource] = useState<'personal' | 'published'>('personal')
  const [publishedShareProjects, setPublishedShareProjects] = useState<ChatProject[]>([])
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null)
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({})
  const [attachmentMessages, setAttachmentMessages] = useState<Record<string, { path: string; name: string; mimeType: string; iv: string }>>({})
  const [projectCards, setProjectCards] = useState<Record<string, ChatProject>>({})
  const attachmentInput = useRef<HTMLInputElement>(null)
  const initialProjectSent = useRef<{ recipient: string; project: string } | null>(null)
  const [groupTitle, setGroupTitle] = useState('')
  const [groupMembers, setGroupMembers] = useState<string[]>([])
  const [groupOpen, setGroupOpen] = useState(false)
  const [month, setMonth] = useState(new Date())
  const [day, setDay] = useState(new Date())
  const [events, setEvents] = useState<CommunityPost[]>([])
  const [eventOpen, setEventOpen] = useState(false)
  const [eventTitle, setEventTitle] = useState('')
  const [description, setDescription] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [eventType, setEventType] = useState('studio')
  const [location, setLocation] = useState('')
  const [onlineUrl, setOnlineUrl] = useState('')
  const [poster, setPoster] = useState<File | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<CommunityPost | null>(null)
  const [reportTarget, setReportTarget] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [reports, setReports] = useState<Report[]>([])
  const [pendingPosts, setPendingPosts] = useState<CommunityPost[]>([])
  const [communityAdmin, setCommunityAdmin] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const eventForm = useRef<HTMLFormElement>(null)
  const identity = useRef(userId)
  const messageRefreshVersion = useRef(0)
  identity.current = userId
  const conversation = conversations.find(item => item.id === selected)
  const username = (id: string) => members.find(member => member.user_id === id)?.username ?? 'Member'
  const label = (item: Conversation) => item.is_group ? item.title : item.title || 'Direct chat'
  const moveConversationToTop = (conversationId: string) => {
    setConversations(current => {
      const unique = Array.from(new Map(current.map(chat => [chat.id, chat])).values())
      const active = unique.find(chat => chat.id === conversationId)
      return active ? [active, ...unique.filter(chat => chat.id !== conversationId)] : unique
    })
  }
  const prepareConversationEncryption = async (conversationId: string) => {
    if (!userId) throw new Error('Sign in to send encrypted chat messages.')
    const identity = await ensureDeviceIdentity(supabase, userId)
    let participantIds = participants
    if (participantIds.length < 2) {
      const participantResult = await supabase.from('community_participants').select('user_id').eq('conversation_id', conversationId)
      if (participantResult.error) throw new Error(participantResult.error.message)
      participantIds = (participantResult.data ?? []).map(item => item.user_id)
    }
    const key = await ensureConversationKey(supabase, conversationId, userId, participantIds, identity)
    conversationKeys.current.set(conversationId, key)
    return key
  }
  const sendEncryptedEnvelope = async (conversationId: string, envelope: object) => {
    if (!userId) return
    const key = await prepareConversationEncryption(conversationId)
    const encryptedBody = await encryptChatMessage(key, JSON.stringify(envelope))
    const result = await supabase.from('community_messages').insert({ conversation_id: conversationId, sender_id: userId, body: encryptedBody, is_encrypted: true }).select('id,sender_id,body,is_encrypted,created_at').single()
    fail(result.error)
    const sent = result.data as Message | null
    if (!sent) throw new Error('Message was not returned by the server.')
    setMessages(current => [...current.filter(message => message.id !== sent.id), sent])
    moveConversationToTop(conversationId)
    void load()
    return sent
  }
  const sendProjectShare = async (project: ChatProject) => {
    if (!selected) return
    const sent = await sendEncryptedEnvelope(selected, { type: 'project', project })
    if (sent) setProjectCards(current => ({ ...current, [sent.id]: project }))
    setPendingProject(null)
    setProjectPickerOpen(false)
  }
  const sendImageAttachment = async (file: File) => {
    if (!selected) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.')
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image smaller than 5 MB.')
    const key = await prepareConversationEncryption(selected)
    const encrypted = await encryptChatAttachment(key, file)
    const path = `${selected}/${crypto.randomUUID()}.enc`
    const upload = await supabase.storage.from('community-chat-media').upload(path, encrypted.ciphertext, { contentType: 'application/octet-stream', upsert: false })
    if (upload.error) throw new Error(upload.error.message)
    try {
      const sent = await sendEncryptedEnvelope(selected, { type: 'image', path, name: file.name, mimeType: file.type, iv: encrypted.iv })
      if (sent) setAttachmentMessages(current => ({ ...current, [sent.id]: { path, name: file.name, mimeType: file.type, iv: encrypted.iv } }))
      setAttachmentFile(null)
      if (attachmentInput.current) attachmentInput.current.value = ''
    } catch (issue) {
      await supabase.storage.from('community-chat-media').remove([path])
      throw issue
    }
  }
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); setNotice(''); try { await action() } catch (issue) { setError(errorText(issue)) } finally { setBusy(false) } }

  const load = async () => {
    if (!userId) return
    const [directory, chats, blocked, planned, moderator, published] = await Promise.all([
      supabase.from('community_members').select('user_id,username').order('username'),
      supabase.rpc('community_conversations'),
      supabase.from('community_blocks').select('blocked_id').eq('blocker_id', userId),
      supabase.from('community_posts').select('*,community_members:community_members!community_posts_author_id_fkey(username)').eq('kind', 'event').gte('ends_at', startOfWeek(startOfMonth(month), { weekStartsOn: 1 }).toISOString()).lte('starts_at', endOfWeek(endOfMonth(month), { weekStartsOn: 1 }).toISOString()).order('starts_at').limit(1000),
      supabase.rpc('community_is_admin'),
      supabase.from('community_posts').select('id,title,description,image_path').eq('kind', 'art').eq('moderation_status', 'approved').order('created_at', { ascending: false }).limit(100),
    ])
    for (const result of [directory, chats, blocked, planned, published]) fail(result.error)
    if (identity.current !== userId) return
    const uniqueChats = Array.from(new Map((chats.data ?? []).map((chat: Conversation) => [chat.id, chat])).values()) as Conversation[]
    setMembers(directory.data ?? []); setConversations(uniqueChats); setBlocks((blocked.data ?? []).map(item => item.blocked_id)); setEvents(planned.data as CommunityPost[] ?? [])
    setPublishedShareProjects(((published.data ?? []) as Array<{ id: string; title: string; description: string; image_path: string }>).map(post => ({ id: post.id, name: post.title, imageUrl: imageUrl(post.image_path), description: post.description, kind: 'publication' })))
    setCommunityAdmin(!moderator.error && moderator.data === true)
  }

  useEffect(() => {
    setMembers([]); setConversations([]); setMessages([]); setDecryptedBodies({}); setBlocks([]); setSelected(null); setMobileThreadOpen(false); setMobileDirectory('members'); setMembersOpen(false); setDraft(''); setReports([]); setParticipants([]); setCommunityAdmin(false)
  }, [userId])

  useEffect(() => {
    if (open && tab === 'planning' && eventOpen) {
      eventForm.current?.querySelector('input')?.focus()
      eventForm.current?.closest('.community-planning')?.scrollTo({ top: 0 })
    }
  }, [open, tab, eventOpen])

  useEffect(() => {
    if (!open || !userId) return
    let active = true
    const refresh = () => { void load().catch(issue => { if (active) setError(errorText(issue)) }) }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => { active = false; window.clearInterval(timer) }
  }, [open, userId, month])

  useEffect(() => {
    if (!open || !userId || !selected) { setMessages([]); setParticipants([]); return }
    let active = true
    setMessages([]); setParticipants([])
    const refresh = async () => {
      const version = messageRefreshVersion.current
      const [history, people] = await Promise.all([
        supabase.from('community_messages').select('id,sender_id,body,is_encrypted,created_at').eq('conversation_id', selected).order('created_at', { ascending: false }).limit(200),
        supabase.from('community_participants').select('user_id').eq('conversation_id', selected),
      ])
      if (!active || version !== messageRefreshVersion.current) return
      fail(history.error); fail(people.error)
      const participantIds = (people.data ?? []).map(item => item.user_id)
      const loadedMessages = (history.data ?? []).reverse() as Message[]
      setMessages(loadedMessages); setParticipants(participantIds)
      const encryptedMessages = loadedMessages.filter(message => message.is_encrypted)
      if (encryptedMessages.length) {
        try {
          const identity = await ensureDeviceIdentity(supabase, userId)
          let conversationKey = conversationKeys.current.get(selected) ?? await unwrapConversationKey(supabase, selected, userId, identity)
          if (conversationKey) conversationKeys.current.set(selected, conversationKey)
          if (conversationKey) {
            const decrypted = await Promise.all(encryptedMessages.map(async message => {
              try {
                const plaintext = await decryptChatMessage(conversationKey as CryptoKey, message.body)
                try {
                  const envelope = JSON.parse(plaintext) as { type?: string; text?: string; project?: ChatProject; path?: string; name?: string; mimeType?: string; iv?: string }
                  if (envelope.type === 'project' && envelope.project) {
                    setProjectCards(current => ({ ...current, [message.id]: envelope.project as ChatProject }))
                    return [message.id, ''] as const
                  }
                  if (envelope.type === 'image' && envelope.path && envelope.iv) {
                    setAttachmentMessages(current => ({ ...current, [message.id]: { path: envelope.path as string, name: envelope.name ?? 'Image', mimeType: envelope.mimeType ?? 'image/jpeg', iv: envelope.iv as string } }))
                    return [message.id, ''] as const
                  }
                  if (envelope.type === 'text' && envelope.text) return [message.id, envelope.text] as const
                } catch {
                  return [message.id, plaintext] as const
                }
                return [message.id, plaintext] as const
              }
              catch (issue) { return [message.id, `Encrypted message unavailable: ${getConversationKeyError(issue)}`] as const }
            }))
            setDecryptedBodies(current => ({ ...current, ...Object.fromEntries(decrypted) }))
          } else {
            setDecryptedBodies(current => ({ ...current, ...Object.fromEntries(encryptedMessages.map(message => [message.id, 'Encrypted message: this browser needs a key backup or the key has not been delivered.'])) }))
          }
        } catch (issue) {
          setDecryptedBodies(current => ({ ...current, ...Object.fromEntries(encryptedMessages.map(message => [message.id, `Encrypted message unavailable: ${getConversationKeyError(issue)}`])) }))
        }
      }
      if (history.data?.length) moveConversationToTop(selected)
    }
    const update = () => { void refresh().catch(issue => { if (active) setError(errorText(issue)) }) }
    update()
    const timer = window.setInterval(update, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [open, userId, selected])

  useEffect(() => {
    if (!open || !userId || !initialUser || initialUser === userId) return
    let active = true
    void supabase.rpc('community_start_chat', { p_members: [initialUser], p_title: '' }).then(({ data, error: issue }) => {
      if (!active) return
      if (issue) setError(issue.message)
      else { setSelected(data); moveConversationToTop(data); setMobileThreadOpen(true); setTab('chat'); void load().catch(problem => setError(errorText(problem))) }
    })
    return () => { active = false }
  }, [open, userId, initialUser])

  useEffect(() => {
    if (!open) {
      setPendingProject(null)
      setAttachmentFile(null)
      setProjectPickerOpen(false)
      return
    }
    if (!selected || !initialUser || !initialProject) return
    if (initialProjectSent.current?.recipient === initialUser && initialProjectSent.current.project === initialProject.id) return
    initialProjectSent.current = { recipient: initialUser, project: initialProject.id }
    setPendingProject(initialProject)
    void run(async () => {
      await sendProjectShare(initialProject)
    })
  }, [open, selected, initialUser, initialProject])

  useEffect(() => {
    if (!selected || !userId) return
    let active = true
    void (async () => {
      const identity = await ensureDeviceIdentity(supabase, userId)
      const conversationKey = conversationKeys.current.get(selected) ?? await unwrapConversationKey(supabase, selected, userId, identity)
      if (!conversationKey) return
      conversationKeys.current.set(selected, conversationKey)
      await Promise.all(Object.entries(attachmentMessages).map(async ([messageId, attachment]) => {
        if (attachmentUrls[messageId]) return
        const downloaded = await supabase.storage.from('community-chat-media').download(attachment.path)
        if (!active || downloaded.error) return
        const ciphertext = await downloaded.data.arrayBuffer()
        const plaintext = await decryptChatAttachment(conversationKey, ciphertext, attachment.iv)
        const url = URL.createObjectURL(new Blob([plaintext], { type: attachment.mimeType }))
        setAttachmentUrls(current => ({ ...current, [messageId]: url }))
      }))
    })().catch((issue: unknown) => setError(errorText(issue)))
    return () => { active = false }
  }, [attachmentMessages, selected, userId])

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const handler = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('#cun-notification, .university-dialog')) return
      if (event.key !== 'Tab') return
      const nodes = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex="0"]') ?? []).filter(node => node.getClientRects().length)
      const first = nodes[0], last = nodes[nodes.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', handler)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', handler); document.body.style.overflow = overflow; previous?.focus() }
  }, [open])

  if (!open) return null
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) })
  const selectedEvents = events.filter(event => occursOn(event, day))
  return <div className="community-overlay"><div className="community-panel" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Community">
    <header className="community-heading"><h2>Community</h2><button type="button" className="community-icon" onClick={onClose} aria-label="Close community" title="Close"><X size={20} /></button></header>
    <div role="tablist" aria-label="Community views" className="community-tabs">
      <button type="button" role="tab" aria-selected={tab === 'chat'} data-cun-title="Chat" data-cun="Find members, start direct or group text conversations, and manage blocks or reports." onClick={() => setTab('chat')}><MessageCircle size={17} /> Chat</button>
      <button type="button" role="tab" aria-selected={tab === 'planning'} data-cun-title="Events" data-cun="Choose a calendar date, add a studio event or online contest, and open published event details." onClick={() => setTab('planning')}><CalendarDays size={17} /> Events</button>
    </div>
    {error && <p role="alert" className="community-error">{error} <button type="button" onClick={() => void run(load)}>Retry</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!userId ? <div className="community-empty"><button type="button" onClick={onConnect}>Sign in</button></div> : tab === 'chat' ? <div className={`community-chat${mobileThreadOpen ? ' mobile-thread-open' : ''} mobile-directory-${mobileDirectory}${initialProject ? ' community-chat-sharing' : ''}`} role="tabpanel" aria-label="Chat" data-cun-title="Chat" data-cun="Choose a conversation, write a message, and press Enter or select Send. Use Shift+Enter for a new line. Select your own message to delete it for everyone after confirmation. Groups are text-only; blocking prevents direct and shared-chat access.">
      <aside className="community-directory">
        {initialProject && <div className="community-share-recipient-heading"><strong>Share: {initialProject.name}</strong><span>Choose a conversation or member</span></div>}
        <button type="button" onClick={() => setGroupOpen(!groupOpen)}><Users size={16} /> New group</button>
        <div className="community-mobile-directory-tabs" role="tablist" aria-label="Chat directory">
          <button type="button" role="tab" aria-selected={mobileDirectory === 'members'} onClick={() => setMobileDirectory('members')}>Members</button>
          <button type="button" role="tab" aria-selected={mobileDirectory === 'conversations'} onClick={() => setMobileDirectory('conversations')}>Conversations</button>
        </div>
        {groupOpen && <form onSubmit={event => { event.preventDefault(); void run(async () => { const result = await supabase.rpc('community_start_chat', { p_members: groupMembers, p_title: groupTitle.trim() }); fail(result.error); setSelected(result.data); moveConversationToTop(result.data); setMobileThreadOpen(true); setGroupOpen(false); setGroupMembers([]); setGroupTitle(''); await load() }) }}>
          <label>Group name<input required maxLength={100} value={groupTitle} onChange={event => setGroupTitle(event.target.value)} /></label>
          {members.filter(member => member.user_id !== userId && !blocks.includes(member.user_id)).map(member => <label className="community-check" key={member.user_id}><input type="checkbox" checked={groupMembers.includes(member.user_id)} onChange={event => setGroupMembers(event.target.checked ? [...groupMembers, member.user_id] : groupMembers.filter(id => id !== member.user_id))} />{member.username}</label>)}
          <button disabled={busy || groupMembers.length < 2} type="submit">Create group</button>
        </form>}
        <div className="community-conversations"><h3>Conversations</h3>{conversations.map(chat => <button type="button" key={chat.id} className={selected === chat.id ? 'selected' : ''} onClick={() => { setSelected(chat.id); moveConversationToTop(chat.id); setMobileThreadOpen(true); setDraft('') }}>{chat.is_group ? <Users size={16} /> : <MessageCircle size={16} />}{label(chat)}{chat.is_group && <span className="community-group-badge">Group</span>}</button>)}</div>
        <input type="search" className="community-member-search" aria-label="Search for members" placeholder="Search for members" value={search} onChange={event => {
          setSearch(event.target.value)
          setMembersOpen(Boolean(event.target.value.trim()))
        }} />
        <details className="community-members" open={membersOpen} onToggle={event => setMembersOpen(event.currentTarget.open)}>
          <summary>Members</summary>
          {members.filter(member => member.user_id !== userId && member.username.toLowerCase().includes(search.trim().toLowerCase())).map(member => <div className="community-person" key={member.user_id}>
          <button type="button" disabled={blocks.includes(member.user_id) || busy} onClick={() => void run(async () => { const result = await supabase.rpc('community_start_chat', { p_members: [member.user_id], p_title: '' }); fail(result.error); setSelected(result.data); moveConversationToTop(result.data); setMobileThreadOpen(true); await load() })}>{member.username}</button>
          <button type="button" className="community-icon" title={blocks.includes(member.user_id) ? 'Unblock user' : 'Block user'} aria-label={`${blocks.includes(member.user_id) ? 'Unblock' : 'Block'} ${member.username}`} disabled={busy} onClick={() => void run(async () => { const result = blocks.includes(member.user_id) ? await supabase.from('community_blocks').delete().eq('blocker_id', userId).eq('blocked_id', member.user_id) : await supabase.from('community_blocks').insert({ blocker_id: userId, blocked_id: member.user_id }); fail(result.error); await load(); setNotice('Block settings updated.') })}><ShieldBan size={15} /></button>
          <button type="button" className="community-icon" title="Report user" aria-label={`Report ${member.username}`} onClick={() => setReportTarget(member.user_id)}><Flag size={15} /></button>
          </div>)}
        </details>
      </aside>
      <section className="community-thread"><header><button type="button" className="community-mobile-back" onClick={() => { setMobileThreadOpen(false); setSelected(null); setMobileDirectory('members'); setMembersOpen(true) }}><ChevronLeft size={16} /> Members</button><h3>{conversation ? label(conversation) : 'Conversations'}{conversation?.is_group && <span className="community-group-badge">Group chat</span>}</h3>{conversation && <button type="button" disabled={busy} onClick={() => void run(async () => { const result = await supabase.rpc('community_leave_chat', { p_conversation: selected }); fail(result.error); setSelected(null); setMobileThreadOpen(false); setMobileDirectory('members'); setMembersOpen(true); await load() })}>Leave chat</button>}</header>
        <p className="community-privacy-notice">Messages are end-to-end encrypted for participating devices. Supabase stores ciphertext and conversation metadata.</p>
        {conversation && <p className="community-participants">{participants.map(username).join(', ')}</p>}
        {messages.some(message => message.sender_id === userId) && <p className="community-delete-hint">Select your message to delete it for everyone.</p>}
        <div className="community-history" role="log" aria-label="Conversation messages" aria-live="polite">{messages.map(message => {
          const own = message.sender_id === userId
          const projectCard = projectCards[message.id]
          const attachmentUrl = attachmentUrls[message.id]
          const content = <><strong>{username(message.sender_id)}</strong>
            {projectCard ? <div className="community-project-share"><strong>Shared project: {projectCard.name}</strong>{projectCard.imageUrl && <img src={projectCard.imageUrl} alt="" />}<small>{[projectCard.size, projectCard.style, projectCard.color].filter(Boolean).join(' · ')}</small>{projectCard.description && <p>{projectCard.description}</p>}{projectCard.kind === 'publication' && <button type="button" onClick={() => window.open(publicationUrl({ id: projectCard.id } as CommunityPost), '_blank', 'noopener,noreferrer')}>View original artwork</button>}</div> :
              attachmentUrl ? <img className="community-chat-image" src={attachmentUrl} alt={attachmentMessages[message.id]?.name ?? 'Chat attachment'} /> :
              <p>{message.is_encrypted ? decryptedBodies[message.id] ?? 'Decrypting...' : message.body}</p>}
            <time dateTime={message.created_at}>{dateTime(message.created_at)}</time></>
          return <article key={message.id} className={own ? 'own' : ''}>{own ? <button type="button" className="community-message" disabled={busy} title="Delete your message for everyone" aria-label={`Delete your message for everyone: ${message.body}`} onClick={() => {
            if (!window.confirm('Delete this message for everyone?')) return
            void run(async () => {
              const result = await supabase.from('community_messages').delete().eq('id', message.id).eq('sender_id', userId).select('id').maybeSingle()
              fail(result.error)
              if (!result.data) throw new Error('The message could not be deleted. It may already have been removed.')
              messageRefreshVersion.current += 1
              setMessages(current => current.filter(item => item.id !== message.id))
              setNotice('Message deleted for everyone.')
            })
          }}>{content}</button> : content}</article>
        })}{selected && !messages.length && <p>No messages yet.</p>}</div>
        <form className="community-composer" onSubmit={event => {
          event.preventDefault()
          if (!selected) return
          void run(async () => {
            if (attachmentFile) {
              await sendImageAttachment(attachmentFile)
            } else if (pendingProject) {
              await sendProjectShare(pendingProject)
            } else if (draft.trim()) {
              const sent = await sendEncryptedEnvelope(selected, { type: 'text', text: draft.trim() })
              if (sent) setDecryptedBodies(current => ({ ...current, [sent.id]: draft.trim() }))
              setDraft('')
            }
            if (draft.trim() && pendingProject) {
              const sent = await sendEncryptedEnvelope(selected, { type: 'text', text: draft.trim() })
              if (sent) setDecryptedBodies(current => ({ ...current, [sent.id]: draft.trim() }))
              setDraft('')
            }
          })
        }}>
          <div className="community-composer-actions">
            <button type="button" onClick={() => setProjectPickerOpen(!projectPickerOpen)} disabled={!selected || busy}>Share saved project</button>
            <button type="button" onClick={() => attachmentInput.current?.click()} disabled={!selected || busy}>Attach picture</button>
            <input ref={attachmentInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => setAttachmentFile(event.target.files?.[0] ?? null)} />
          </div>
          {projectPickerOpen && <div className="community-project-picker">
            <div className="community-project-picker-tabs" role="tablist" aria-label="Project source">
              <button type="button" role="tab" aria-selected={projectPickerSource === 'personal'} onClick={() => setProjectPickerSource('personal')}>My projects</button>
              <button type="button" role="tab" aria-selected={projectPickerSource === 'published'} onClick={() => setProjectPickerSource('published')}>Published artwork</button>
            </div>
            {projectPickerSource === 'personal' ? (
              projects.length ? projects.map(project => <button type="button" key={project.id} onClick={() => {
                setPendingProject({ id: project.id, name: project.name, imageUrl: project.artwork ?? undefined, size: project.size, style: project.style, color: project.color, description: project.notes, kind: 'personal' })
                setProjectPickerOpen(false)
              }}>{project.artwork && <img src={project.artwork} alt="" />}<span>{project.name}</span></button>) : <p>No saved projects available.</p>
            ) : (
              publishedShareProjects.length ? publishedShareProjects.map(project => <button type="button" key={project.id} onClick={() => {
                setPendingProject(project)
                setProjectPickerOpen(false)
              }}>{project.imageUrl && <img src={project.imageUrl} alt="" />}<span>{project.name}</span></button>) : <p>No published artwork available.</p>
            )}
          </div>}
          {pendingProject && <div className="community-pending-project"><strong>Shared project: {pendingProject.name}</strong>{pendingProject.imageUrl && <img src={pendingProject.imageUrl} alt="" />}<small>{[pendingProject.size, pendingProject.style, pendingProject.color].filter(Boolean).join(' · ')}</small><button type="button" disabled={busy || !selected} onClick={() => void run(async () => { await sendProjectShare(pendingProject) })}>Send project</button><button type="button" onClick={() => setPendingProject(null)}>Remove</button></div>}
          {attachmentFile && <div className="community-pending-project"><strong>{attachmentFile.name}</strong><button type="button" onClick={() => setAttachmentFile(null)}>Remove</button></div>}
          <textarea aria-label="Message" placeholder="Write an encrypted message" maxLength={4000} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
            event.preventDefault()
            if (!event.repeat && !busy && selected && draft.trim()) event.currentTarget.form?.requestSubmit()
          }} disabled={!selected || busy} /><button type="submit" className="community-icon" title="Send message" aria-label="Send message" disabled={!selected || !draft.trim() || busy}><Send size={20} /></button>
        </form>
      </section>
    </div> : <section role="tabpanel" aria-label="Events" className="community-planning" data-cun-title="Events" data-cun="Use Add Event to publish an event with dates, a poster, and a studio address or HTTPS online link.">
      <div className="community-calendar-toolbar"><button type="button" className="community-icon" title="Previous month" aria-label="Previous month" disabled={eventOpen} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></button><h3>{format(month, 'MMMM yyyy')}</h3><button type="button" className="community-icon" title="Next month" aria-label="Next month" disabled={eventOpen} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></button><button type="button" disabled={eventOpen} onClick={() => { setMonth(new Date()); setDay(new Date()) }}>Today</button><button type="button" aria-expanded={eventOpen} aria-controls="community-event-editor" disabled={eventOpen || busy} onClick={() => { setStart(`${format(day, 'yyyy-MM-dd')}T10:00`); setEnd(`${format(day, 'yyyy-MM-dd')}T11:00`); setError(''); setNotice(''); setEventOpen(true) }}><Plus size={16} /> Add Event</button></div>
      {!eventOpen && <div className="community-calendar" role="group" aria-label="Calendar">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(name => <span className="weekday" key={name}>{name}</span>)}{days.map(date => { const count = events.filter(event => occursOn(event, date)).length; return <button type="button" key={date.toISOString()} className={`${isSameMonth(date, month) ? '' : 'outside'} ${isSameDay(date, day) ? 'selected' : ''}`} aria-label={`${format(date, 'EEEE, MMMM d, yyyy')}${count ? `, ${count} events` : ''}`} aria-pressed={isSameDay(date, day)} onClick={() => setDay(date)}><span>{format(date, 'd')}</span>{count > 0 && <small>{count}</small>}</button> })}</div>}
      <p className="community-timezone">{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      {eventOpen && <form id="community-event-editor" ref={eventForm} className="community-event-form" data-cun-title="Add Event" data-cun="Enter a title, event type, start and end, description, studio address or online HTTPS link, and a JPG/PNG/WebP poster under 5 MB. Publish event makes it public." onSubmit={event => { event.preventDefault(); void run(async () => {
        const startDate = new Date(start), endDate = new Date(end)
        if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) || endDate <= startDate) throw new Error('The event must end after it starts.')
        if (!poster) throw new Error('Choose an event poster.')
        if (eventType !== 'studio' && !safeUrl(onlineUrl)) throw new Error('Enter a valid HTTPS event link.')
        const path = await uploadCommunityImage(poster, userId)
        const result = await supabase.from('community_posts').insert({ author_id: userId, kind: 'event', title: eventTitle.trim(), description: description.trim(), image_path: path, starts_at: startDate.toISOString(), ends_at: endDate.toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, event_type: eventType, location: eventType === 'studio' ? location.trim() : '', online_url: eventType !== 'studio' ? safeUrl(onlineUrl) : '', moderation_status: 'approved' })
        if (result.error) { await supabase.storage.from('community-media').remove([path]); fail(result.error) }
        setEventOpen(false); setEventTitle(''); setDescription(''); setPoster(null); setMonth(startDate); setDay(startDate); onPublished(); setNotice('Event published.')
      }) }}>
        <h3>Add Event</h3><label>Title<input required maxLength={120} value={eventTitle} onChange={event => setEventTitle(event.target.value)} /></label>
        <label>Type<select value={eventType} onChange={event => setEventType(event.target.value)}><option value="studio">Studio event</option><option value="online">Online event</option><option value="contest">Online contest</option></select></label>
        <label>Starts<input required type="datetime-local" value={start} onChange={event => setStart(event.target.value)} /></label><label>Ends<input required type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} /></label>
        {eventType === 'studio' ? <label>Studio / address<input required maxLength={300} value={location} onChange={event => setLocation(event.target.value)} /></label> : <label>Event link<input required type="url" maxLength={1000} value={onlineUrl} onChange={event => setOnlineUrl(event.target.value)} /></label>}
        <label>Description<textarea required maxLength={5000} value={description} onChange={event => setDescription(event.target.value)} /></label><label>Poster<input required type="file" accept="image/png,image/jpeg,image/webp" onChange={event => setPoster(event.target.files?.[0] ?? null)} /></label>
        <button disabled={busy} type="submit">{busy ? 'Publishing...' : 'Publish event'}</button><button type="button" disabled={busy} onClick={() => setEventOpen(false)}>Cancel</button>
      </form>}
      <h3>{format(day, 'EEEE, MMMM d')}</h3>{!selectedEvents.length && <p>No events scheduled.</p>}<div className="community-agenda">{selectedEvents.map(event => <button type="button" key={event.id} onClick={() => setSelectedEvent(event)}><img src={imageUrl(event.image_path)} alt="" /><span><strong>{event.title}</strong><time>{event.starts_at && dateTime(event.starts_at)}</time><span>{event.community_members?.username}</span></span></button>)}</div>
    </section>}
    {(isAdmin || communityAdmin) && <details className="community-moderation"><summary onClick={() => void run(async () => {
      const [reportResult, pendingResult] = await Promise.all([
        supabase.from('community_reports').select('*').eq('resolved', false).order('created_at'),
        supabase.from('community_posts').select('*,community_members:community_members!community_posts_author_id_fkey(username)').eq('kind', 'art').eq('moderation_status', 'pending').order('created_at', { ascending: false }),
      ])
      fail(reportResult.error); fail(pendingResult.error)
      setReports(reportResult.data ?? [])
      setPendingPosts(pendingResult.data as CommunityPost[] ?? [])
    })}>Moderation queue</summary>
      {pendingPosts.map(post => <article key={post.id}><img src={imageUrl(post.image_path)} alt={post.title} /><strong>{post.title}</strong><p>{post.description}</p><button type="button" onClick={() => void run(async () => { const result = await supabase.rpc('community_moderate_post', { p_post_id: post.id, p_status: 'approved', p_reason: '' }); fail(result.error); setPendingPosts(current => current.filter(item => item.id !== post.id)); onPublished(); setNotice('Artwork approved.') })}>Approve</button><button type="button" onClick={() => void run(async () => { const reasonText = window.prompt('Reason for rejection:', 'Explicit or inappropriate public artwork')?.trim(); if (!reasonText || reasonText.length < 5) return; const result = await supabase.rpc('community_moderate_post', { p_post_id: post.id, p_status: 'rejected', p_reason: reasonText }); fail(result.error); setPendingPosts(current => current.filter(item => item.id !== post.id)); onPublished(); setNotice('Artwork rejected.') })}>Reject</button></article>)}
      {reports.map(report => <article key={report.id}><strong>{username(report.target_user_id)}</strong><p>{report.reason}</p>{report.post_id && <button type="button" onClick={() => void run(async () => { const result = await supabase.from('community_posts').delete().eq('id', report.post_id); fail(result.error); onPublished(); setNotice('Reported publication removed.') })}>Remove publication</button>}<button type="button" onClick={() => void run(async () => { const result = await supabase.from('community_reports').update({ resolved: true }).eq('id', report.id); fail(result.error); setReports(current => current.filter(item => item.id !== report.id)) })}>Resolve</button></article>)}
    </details>}
    {reportTarget && <form className="community-report" data-cun-title="Report user" data-cun="Provide a reason for moderators. Reports are visible only to you and authorized moderators." onSubmit={event => { event.preventDefault(); void run(async () => { const result = await supabase.from('community_reports').insert({ reporter_id: userId, target_user_id: reportTarget, reason: reason.trim() }); fail(result.error); setReportTarget(null); setReason(''); setNotice('Report sent to the administrators.') }) }}><h3>Report user</h3><label>Reason<textarea required minLength={5} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label><button type="submit" disabled={busy}>Submit report</button><button type="button" onClick={() => setReportTarget(null)}>Cancel</button></form>}
    {selectedEvent && <PublicationDetails post={selectedEvent} userId={userId} onClose={() => setSelectedEvent(null)} onChat={id => { setSelectedEvent(null); setTab('chat'); void run(async () => { const result = await supabase.rpc('community_start_chat', { p_members: [id], p_title: '' }); fail(result.error); setSelected(result.data); await load() }) }} onChanged={() => { onPublished(); void run(load) }} onEdited={updated => { setSelectedEvent(updated); setEvents(current => current.map(item => item.id === updated.id ? updated : item)); onPublished() }} />}
  </div></div>
}

export function CommunityFeed({ userId, version, onChat, onSignIn }: { userId: string | null; version: number; onChat: (id: string, project?: ChatProject) => void; onSignIn: () => void }) {
  const [posts, setPosts] = useState<CommunityPost[]>([])
  const [selected, setSelected] = useState<CommunityPost | null>(null)
  const [error, setError] = useState('')
  const [pageSize, setPageSize] = useState(12)
  const [refresh, setRefresh] = useState(0)
  const [ratingVersion, setRatingVersion] = useState(0)
  const sharedPostId = useRef(new URLSearchParams(window.location.search).get('publication'))
  useEffect(() => {
    let active = true
    setPosts([])
    if (!new URLSearchParams(window.location.search).has('publication')) setSelected(null)
    void supabase.from('community_posts').select('*,community_members:community_members!community_posts_author_id_fkey(username)').eq('moderation_status', 'approved').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(pageSize).then(({ data, error: issue }) => {
      if (!active) return
      if (issue) setError(issue.code === '42P01' || issue.code === 'PGRST205' ? 'Community publishing is not yet available.' : issue.message)
      else { setError(''); setPosts(data as CommunityPost[] ?? []) }
    })
    return () => { active = false }
  }, [userId, version, pageSize, refresh])
  useEffect(() => {
    const postId = sharedPostId.current
    if (!postId) return
    let active = true
    void supabase.from('community_posts').select('*,community_members:community_members!community_posts_author_id_fkey(username)').eq('id', postId).eq('moderation_status', 'approved').maybeSingle().then(({ data, error: issue }) => {
      if (!active) return
      if (issue) setError(issue.message)
      else if (data) setSelected(data as CommunityPost)
      else setError('This public post is no longer available.')
    })
    return () => { active = false }
  }, [])
  const closeSelected = () => {
    setSelected(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('publication')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }
  return <div className="community-feed" data-cun-title="Public gallery" data-cun="Artwork and event posters appear newest first. Open a post for details; share public posts or use the card's quick rating, Message, and Comment controls.">{error && <p role="status">{error}</p>}<div className="community-feed-grid">{posts.map(post => <article key={post.id} className="community-post">
    <button type="button" className="community-post-image" onClick={() => setSelected(post)} aria-label={`Open ${post.title}`}><img loading="lazy" src={imageUrl(post.image_path)} alt={post.title} /></button>
    <div className="community-post-copy">
      {post.kind === 'event' && <span className="community-kind">{post.event_type === 'contest' ? 'Contest' : 'Event'}</span>}
      <button type="button" className="community-post-title" onClick={() => setSelected(post)}>{post.title}</button>
      <div className="community-post-byline"><strong>{post.community_members?.username ?? 'Member'}</strong><time dateTime={post.created_at}>{new Date(post.created_at).toLocaleDateString()}</time></div>
      <div className="community-card-actions">
        {post.kind === 'art' && <PostRating post={post} userId={userId} compact version={ratingVersion} />}
        <PublicationShare post={post} userId={userId} onChat={onChat} onSignIn={onSignIn} />
        <button type="button" className="community-small-message" title={`Message ${post.author_id === userId ? 'publisher' : `publisher ${post.community_members?.username ?? ''}`}`} aria-label={`Message publisher of ${post.title}`} onClick={() => userId ? onChat(post.author_id, { id: post.id, name: post.title, imageUrl: imageUrl(post.image_path), description: post.description, kind: 'publication' }) : onSignIn()} disabled={post.author_id === userId}><MessageCircle size={15} /> Message</button>
      </div>
      <QuickComment post={post} userId={userId} onSignIn={onSignIn} />
      <SaleControls postId={post.id} authorId={post.author_id} kind={post.kind} compact onOpen={() => setSelected(post)} />
    </div>
  </article>)}</div>{posts.length === pageSize && <button type="button" onClick={() => setPageSize(current => current + 12)}>Load more</button>}{selected && <PublicationDetails post={selected} userId={userId} onClose={closeSelected} onChat={onChat} onSignIn={onSignIn} onChanged={() => { closeSelected(); setRefresh(current => current + 1) }} onEdited={updated => { setSelected(updated); setPosts(current => current.map(item => item.id === updated.id ? updated : item)) }} onRated={() => setRatingVersion(current => current + 1)} />}</div>
}

function PublicationDetails({ post, userId, onClose, onChat, onSignIn, onChanged, onEdited, onRated }: { post: CommunityPost; userId: string | null; onClose: () => void; onChat: (id: string, project?: ChatProject) => void; onSignIn?: () => void; onChanged: () => void; onEdited: (post: CommunityPost) => void; onRated?: () => void }) {
  const [comments, setComments] = useState<Comment[]>([])
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [report, setReport] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => { closeOtherShareMenus() }, [])
  const load = async () => {
    const responses = await supabase.from('community_comments').select('*,community_members:community_members!community_comments_author_id_fkey(username)').eq('post_id', post.id).order('created_at').limit(200)
    fail(responses.error); setComments(responses.data as Comment[] ?? [])
  }
  useEffect(() => { void load().catch(issue => setError(errorText(issue))) }, [post.id, userId])
  const connect = () => { onClose(); if (userId) onChat(post.author_id, { id: post.id, name: post.title, imageUrl: imageUrl(post.image_path), description: post.description, kind: 'publication' }); else onSignIn?.() }
  const act = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (issue) { setError(errorText(issue)) } finally { setBusy(false) } }
  return <div className="community-detail-overlay"><section className="community-detail" role="dialog" aria-modal="true" aria-label={post.title}><header><h2>{post.title}</h2><button type="button" className="community-icon" onClick={onClose} title="Close publication" aria-label="Close publication"><X /></button></header><img className="community-detail-image" src={imageUrl(post.image_path)} alt={post.title} /><p><strong>{post.community_members?.username ?? 'Member'}</strong> · {dateTime(post.created_at)}</p><p className="community-description">{post.description}</p>
    {post.kind === 'event' && <div className="community-event-details"><p>{post.starts_at && dateTime(post.starts_at, post.timezone)} – {post.ends_at && dateTime(post.ends_at, post.timezone)} ({post.timezone})</p>{post.location && <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(post.location)}`}>{post.location} · Google Maps</a>}{safeUrl(post.online_url) && <a href={safeUrl(post.online_url)} target="_blank" rel="noreferrer">Open event</a>}</div>}
    {error && <p role="alert" className="community-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {userId === post.author_id && <button type="button" className="community-edit-button" onClick={() => setEditing(!editing)} disabled={busy}><Pencil size={14} /> Edit post</button>}
    {editing && userId === post.author_id && <PostEditor post={post} userId={userId} onCancel={() => setEditing(false)} onSaved={updated => { onEdited(updated); setEditing(false); setNotice('Post updated.') }} />}
    <SaleControls postId={post.id} authorId={post.author_id} kind={post.kind} onClose={onClose} />
    <div className="community-detail-actions"><PublicationShare post={post} userId={userId} onChat={onChat} onSignIn={onSignIn} /><button type="button" disabled={post.author_id === userId} onClick={connect}><MessageCircle size={16} /> Message {post.community_members?.username}</button>{userId && userId !== post.author_id && <><button type="button" disabled={busy} onClick={() => void act(async () => { const result = await supabase.from('community_blocks').upsert({ blocker_id: userId, blocked_id: post.author_id }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true }); fail(result.error); onChanged() })}><ShieldBan size={16} /> Block</button><button type="button" onClick={() => setReport(!report)}><Flag size={16} /> Report</button></>}{userId === post.author_id && <button type="button" disabled={busy} onClick={() => { if (window.confirm('Remove this publication from the public feed?')) void act(async () => { const result = await supabase.from('community_posts').delete().eq('id', post.id); fail(result.error); await supabase.storage.from('community-media').remove([post.image_path]); onChanged() }) }}><Trash2 size={16} /> Unpublish</button>}</div>
    {report && <form onSubmit={event => { event.preventDefault(); void act(async () => { const result = await supabase.from('community_reports').insert({ reporter_id: userId, target_user_id: post.author_id, post_id: post.id, reason: reason.trim() }); fail(result.error); setReport(false); setNotice('Report sent to administrators.') }) }}><label>Report reason<textarea required minLength={5} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label><button type="submit" disabled={busy}>Submit report</button></form>}
    {post.kind === 'art' && <PostRating post={post} userId={userId} compact onRated={onRated} />}
    <h3>Comments</h3><div className="community-comments">{comments.map(item => <article key={item.id}><strong>{item.community_members?.username ?? 'Member'}</strong><p>{item.body}</p><time>{dateTime(item.created_at)}</time>{item.author_id === userId && <button type="button" className="community-icon" title="Delete comment" aria-label="Delete comment" onClick={() => void act(async () => { const result = await supabase.from('community_comments').delete().eq('id', item.id); fail(result.error); await load() })}><Trash2 size={14} /></button>}</article>)}</div>
    {userId ? <form onSubmit={event => { event.preventDefault(); void act(async () => { const result = await supabase.from('community_comments').insert({ post_id: post.id, author_id: userId, body: comment.trim() }); fail(result.error); setComment(''); await load() }) }}><label>Comment<textarea required maxLength={2000} value={comment} onChange={event => setComment(event.target.value)} /></label><button type="submit" disabled={busy || !comment.trim()}>Post comment</button></form> : <button type="button" onClick={connect}>Sign in to rate or comment</button>}
  </section></div>
}