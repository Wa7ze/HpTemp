// Data layer: TanStack Query de-duplicates identical in-flight requests, shares
// cached results between components (e.g. the sidebar badge and the Tickets page
// read the same approvals query) and lets mutations update the UI optimistically.
import {
  QueryClient, useQuery, useInfiniteQuery, useMutation, useQueryClient,
  type QueryKey, type InfiniteData,
} from '@tanstack/react-query'
import api, { errorMessage } from './api'
import { toast } from './toast'
import { translate, type TKey } from '../i18n'
import type { Ticket, Device, Site, Options, Stats, AppUser, InfoLog, Photo, UserRef } from './types'

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,          // reuse data for 30 s instead of refetching on every mount
        gcTime: 10 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  })
}

export const qk = {
  tickets:          ['tickets'] as const,
  approvalsMy:      ['approvals', 'my'] as const,
  approvalsHistory: ['approvals', 'history'] as const,
  devices:          ['devices'] as const,
  options:          ['options'] as const,
  sites:            ['sites'] as const,
  stats:            ['stats'] as const,
  users:            ['users'] as const,
  myDevices:        ['devices', 'my'] as const,
  clearances:       ['clearances'] as const,
  infoLogs:         ['info-logs'] as const,
  photos: (kind: PhotoKind, id: number) => ['photos', kind, id] as const,
  photo:  (kind: PhotoKind, id: number) => ['photo', kind, id] as const,
}

const get = <T,>(url: string) => () => api.get<T>(url).then(r => r.data)

// ── Queries ──────────────────────────────────────────────────────────────────
export const useTickets          = () => useQuery({ queryKey: qk.tickets, queryFn: get<Ticket[]>('/tickets') })
export const useApprovalsMy      = () => useQuery({ queryKey: qk.approvalsMy, queryFn: get<Ticket[]>('/tickets/approvals/my') })
export const useApprovalsHistory = () => useQuery({ queryKey: qk.approvalsHistory, queryFn: get<Ticket[]>('/tickets/approvals/history') })
export const useDevices          = () => useQuery({ queryKey: qk.devices, queryFn: get<Device[]>('/devices') })
export const useOptions          = () => useQuery({ queryKey: qk.options, queryFn: get<Options>('/devices/options'), staleTime: 5 * 60_000 })
export const useSites            = () => useQuery({ queryKey: qk.sites, queryFn: get<Site[]>('/sites'), staleTime: 5 * 60_000 })
export const useStats            = () => useQuery({ queryKey: qk.stats, queryFn: get<Stats>('/devices/stats') })
export const useMyDevice         = () => useQuery({ queryKey: qk.myDevices, queryFn: get<Device[]>('/devices/my'), select: d => d[0] ?? null })
export const useUsers = (enabled = true) =>
  useQuery({ queryKey: qk.users, queryFn: get<AppUser[]>('/users'), enabled, staleTime: 2 * 60_000 })

// Server-paginated lists ("Load more")
export const PAGE_SIZE = 50

function usePaged<T>(key: QueryKey, url: string) {
  return useInfiniteQuery({
    queryKey: key,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await api.get<T[]>(url, { params: { limit: PAGE_SIZE, offset: pageParam } })
      return { items: res.data, total: Number(res.headers['x-total-count'] ?? res.data.length), offset: pageParam }
    },
    getNextPageParam: last => {
      const next = last.offset + last.items.length
      return next < last.total && last.items.length > 0 ? next : undefined
    },
  })
}
export const useClearances = () => usePaged<Device>(qk.clearances, '/devices/clearances')
export const useInfoLogs   = () => usePaged<InfoLog>(qk.infoLogs, '/users/info-logs')
export type Paged<T> = InfiniteData<{ items: T[]; total: number; offset: number }, number>

// Attachments: list = thumbnails only; the full file is fetched on demand
export type PhotoKind = 'device' | 'ticket'
const photoBase = (kind: PhotoKind, id: number) => kind === 'device' ? `/devices/${id}/photos` : `/tickets/${id}/photos`
const photoItem = (kind: PhotoKind, photoId: number) => kind === 'device' ? `/devices/photos/${photoId}` : `/tickets/ticket-photos/${photoId}`

export const usePhotos = (kind: PhotoKind, id: number) =>
  useQuery({ queryKey: qk.photos(kind, id), queryFn: get<Photo[]>(photoBase(kind, id)) })

export function useFetchFullPhoto() {
  const qc = useQueryClient()
  return (kind: PhotoKind, photoId: number) =>
    qc.fetchQuery({ queryKey: qk.photo(kind, photoId), queryFn: get<Photo>(photoItem(kind, photoId)), staleTime: Infinity })
}

/** Upload files in parallel, at most 3 at a time. Resolves with the uploaded photo records. */
export async function uploadFiles(kind: PhotoKind, id: number, files: File[]): Promise<{ ok: Photo[]; failed: number }> {
  const ok: Photo[] = []
  let failed = 0
  const queue = [...files]
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const fd = new FormData()
      fd.append('file', f)
      try {
        const { data } = await api.post<Photo>(photoBase(kind, id), fd, { timeout: 90_000 })
        ok.push(data)
      } catch { failed++ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker))
  return { ok, failed }
}

export function usePhotoMutations(kind: PhotoKind, id: number) {
  const qc = useQueryClient()
  const key = qk.photos(kind, id)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    if (kind === 'device') qc.invalidateQueries({ queryKey: qk.devices })
  }
  const upload = useMutation({
    mutationFn: (files: File[]) => uploadFiles(kind, id, files),
    onSuccess: ({ ok, failed }) => {
      qc.setQueryData<Photo[]>(key, old => [...(old ?? []), ...ok])
      if (failed) toast.error(translate('attach.someFailed', { n: failed }))
    },
    onSettled: done,
  })
  const remove = optimistic<number>(qc, {
    mutationFn: photoId => api.delete(photoItem(kind, photoId)),
    updates: photoId => [[key, (old: Photo[]) => old.filter(p => p.id !== photoId)]],
    invalidate: [key, ...(kind === 'device' ? [qk.devices] : [])],
    errorKey: 'err.deleteFailed',
  })
  return { upload, remove: useMutation(remove) }
}

// ── Optimistic mutation helper ───────────────────────────────────────────────
type Update = [QueryKey, (old: any) => any]

function optimistic<V, R = unknown>(qc: QueryClient, cfg: {
  mutationFn: (v: V) => Promise<R>
  updates: (v: V) => Update[]
  invalidate: QueryKey[]
  errorKey: TKey
  successKey?: TKey
}) {
  return {
    mutationFn: cfg.mutationFn,
    onMutate: async (v: V) => {
      const snapshots: [QueryKey, unknown][] = []
      for (const [key, fn] of cfg.updates(v)) {
        await qc.cancelQueries({ queryKey: key })
        // Update every cached query under this key prefix
        for (const [k, data] of qc.getQueriesData({ queryKey: key })) {
          snapshots.push([k, data])
          if (data !== undefined) qc.setQueryData(k, fn(data))
        }
      }
      return { snapshots }
    },
    onError: (err: unknown, _v: V, ctx?: { snapshots: [QueryKey, unknown][] }) => {
      ctx?.snapshots.forEach(([k, d]) => qc.setQueryData(k, d))
      toast.error(errorMessage(err, cfg.errorKey))
    },
    onSuccess: () => { if (cfg.successKey) toast.success(translate(cfg.successKey)) },
    onSettled: () => { cfg.invalidate.forEach(k => qc.invalidateQueries({ queryKey: k })) },
  }
}

const mapList = <T extends { id: number }>(id: number, fn: (x: T) => T) =>
  (old: T[]) => old.map(x => (x.id === id ? fn(x) : x))
const dropFromList = <T extends { id: number }>(id: number) => (old: T[]) => old.filter(x => x.id !== id)
const dropFromPaged = <T extends { id: number }>(id: number) => (old: Paged<T>) => ({
  ...old,
  pages: old.pages.map(p => ({ ...p, items: p.items.filter(x => x.id !== id), total: Math.max(0, p.total - 1) })),
})

const TICKET_KEYS: QueryKey[] = [qk.tickets, ['approvals'], qk.stats]
const DEVICE_KEYS: QueryKey[] = [qk.devices, qk.options, qk.clearances, qk.stats]

// ── Ticket mutations ─────────────────────────────────────────────────────────
export function useCloseTicket(me: UserRef | null) {
  const qc = useQueryClient()
  return useMutation(optimistic<{ id: number; notes: string }>(qc, {
    mutationFn: ({ id, notes }) => api.patch(`/tickets/${id}/close`, { resolution_notes: notes }),
    updates: ({ id, notes }) => [[qk.tickets, mapList<Ticket>(id, t => ({
      ...t, status: 'Closed', resolution_notes: notes, closer: me, closed_by: me?.id ?? null,
      updated_at: new Date().toISOString(),
    }))]],
    invalidate: TICKET_KEYS,
    errorKey: 'err.closeFailed',
    successKey: 'toast.ticketClosed',
  }))
}

export function useUpdateTicket() {
  const qc = useQueryClient()
  return useMutation(optimistic<{ id: number; patch: Partial<Ticket> & Record<string, unknown> }>(qc, {
    mutationFn: ({ id, patch }) => api.patch(`/tickets/${id}`, patch),
    updates: ({ id, patch }) => [[qk.tickets, mapList<Ticket>(id, t => ({ ...t, ...stripUndefined(patch) }))]],
    invalidate: TICKET_KEYS,
    errorKey: 'err.saveFailed',
    successKey: 'toast.saved',
  }))
}

export function useApproval() {
  const qc = useQueryClient()
  return useMutation(optimistic<{ id: number; action: 'approve' | 'reject'; reason?: string }>(qc, {
    mutationFn: ({ id, action, reason }) => api.patch(`/tickets/${id}/approve`, { action, reason }),
    updates: ({ id, action }) => [
      [qk.approvalsMy, dropFromList<Ticket>(id)],
      [qk.tickets, mapList<Ticket>(id, t => ({ ...t, approval_status: action === 'approve' ? 'approved' : 'rejected' }))],
    ],
    invalidate: TICKET_KEYS,
    errorKey: 'err.saveFailed',
  }))
}

// ── Device mutations ─────────────────────────────────────────────────────────
export function useClearDevice() {
  const qc = useQueryClient()
  return useMutation(optimistic<{ id: number; notes: string | null }>(qc, {
    mutationFn: ({ id, notes }) => api.patch(`/devices/${id}/clear`, { clearance_notes: notes }),
    updates: ({ id }) => [[qk.devices, dropFromList<Device>(id)]],
    invalidate: DEVICE_KEYS,
    errorKey: 'err.clearFailed',
    successKey: 'toast.movedToClearances',
  }))
}

export function useRestoreDevice() {
  const qc = useQueryClient()
  return useMutation(optimistic<number>(qc, {
    mutationFn: id => api.patch(`/devices/${id}/restore`),
    updates: id => [[qk.clearances, dropFromPaged<Device>(id)]],
    invalidate: DEVICE_KEYS,
    errorKey: 'err.restoreFailed',
    successKey: 'toast.restored',
  }))
}

export function useUpdateDevice() {
  const qc = useQueryClient()
  return useMutation(optimistic<{ id: number; patch: Partial<Device>; userId?: number; userPatch?: { email?: string; role?: string } }>(qc, {
    mutationFn: async ({ id, patch, userId, userPatch }) => {
      // Independent requests run in parallel
      await Promise.all([
        api.patch(`/devices/${id}`, patch),
        userId && userPatch && Object.keys(userPatch).length ? api.patch(`/users/${userId}`, userPatch) : null,
      ])
    },
    updates: ({ id, patch, userPatch }) => [[qk.devices, mapList<Device>(id, d => ({
      ...d, ...patch,
      assigned_user: d.assigned_user && userPatch ? { ...d.assigned_user, ...stripUndefined(userPatch) } : d.assigned_user,
    }))]],
    invalidate: [...DEVICE_KEYS, qk.users],
    errorKey: 'err.saveFailed',
    successKey: 'toast.saved',
  }))
}

export function useSiteMutations() {
  const qc = useQueryClient()
  const rename = useMutation(optimistic<{ id: number; name: string }>(qc, {
    mutationFn: ({ id, name }) => api.patch(`/sites/${id}`, { name }),
    updates: ({ id, name }) => [[qk.sites, mapList<Site>(id, s => ({ ...s, name }))]],
    invalidate: [qk.sites, ...DEVICE_KEYS],
    errorKey: 'err.saveFailed',
  }))
  const add = useMutation(optimistic<string>(qc, {
    mutationFn: name => api.post('/sites', { name }),
    updates: name => [[qk.sites, (old: Site[]) => [...old, { id: -Date.now(), name }]]],
    invalidate: [qk.sites, qk.options],
    errorKey: 'err.saveFailed',
  }))
  return { rename, add }
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
}
