// Data issues, imports and Users & Access: API shapes + TanStack Query hooks
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api, { errorMessage, UPLOAD_TIMEOUT } from './api'
import { toast } from './toast'
import type { Device } from './types'

// ── Data issues ──────────────────────────────────────────────────────────────
export interface IssueDevice extends Pick<Device, 'id' | 'brand' | 'model' | 'serial_number' | 'device_name' | 'lp_os' | 'pc_os' | 'has_laptop' | 'has_pc' | 'cleared' | 'site' | 'location'> {
  type: string | null; assigned_user_id: number | null; location_id: number | null
}
export interface DataIssue {
  id: number
  kind: string
  status: string
  created_at: string | null
  details: Record<string, any>
  device: IssueDevice | null
  user: { id: number; name: string | null; employee_no: string | null; location_id: number | null; department_id: number | null; company_id: number | null; department_candidates: string[] } | null
  holders: { device_id: number; user_id: number | null; user_name: string | null; device: IssueDevice | null }[]
  source_file: { id: number; filename: string | null } | null
}
export interface IssueSummary { total: number; by_kind: Record<string, number> }

export const useDataIssueSummary = (enabled = true) =>
  useQuery({ queryKey: ['data-issues', 'summary'], enabled, queryFn: () => api.get<IssueSummary>('/data-issues/summary').then(r => r.data) })
export const useDataIssues = () =>
  useQuery({ queryKey: ['data-issues', 'list'], queryFn: () => api.get<DataIssue[]>('/data-issues').then(r => r.data) })

/** Resolve an issue; it disappears at once and comes back if the server refuses. */
export function useResolveIssue() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action, data }: { id: number; action: string; data?: Record<string, unknown> }) =>
      api.post(`/data-issues/${id}/resolve`, { action, data: data ?? {} }).then(r => r.data),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: ['data-issues', 'list'] })
      const prev = qc.getQueryData<DataIssue[]>(['data-issues', 'list'])
      qc.setQueryData<DataIssue[]>(['data-issues', 'list'], list => list?.filter(i => i.id !== id))
      return { prev }
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['data-issues', 'list'], ctx.prev)
      toast.error(errorMessage(err, 'issues.failed'))
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['data-issues'] })
      qc.invalidateQueries({ queryKey: ['devices'] })
    },
  })
}

// ── People search (pickers) ──────────────────────────────────────────────────
export interface PersonHit { id: number; name: string; employee_no: string | null; location_id: number | null; is_active: boolean }
export const usePeopleSearch = (q: string) =>
  useQuery({ queryKey: ['people', q], queryFn: () => api.get<PersonHit[]>('/import/people', { params: { q } }).then(r => r.data), staleTime: 30_000 })

// ── Import ───────────────────────────────────────────────────────────────────
export interface FieldRow {
  key: string; label: string; form: any; form_display: string | null; db: any; db_display: string | null
  action: 'set' | 'fill' | 'same' | 'conflict'; choice: 'keep' | 'use'; superseded_by?: string
}
export interface DevicePlan {
  idx: number | string; legacy?: boolean; type: string | null; brand: string | null; model: string | null; serial: string | null
  computer_name?: string | null; status?: string | null
  device_id: number | null; holder_id: number | null; holder_name: string | null
  choices: string[]; action: string; changes: FieldRow[]; replaces?: number[]
}
export interface Suggestion { id: number; name: string; score: number; reason: string; is_active: boolean }
export interface RecordPlan {
  skipped?: boolean; record: number
  employee: { status: 'matched' | 'review' | 'new'; user_id: number | null; user_name?: string; by: string | null; suggestions: Suggestion[]; name_differs: boolean; inactive?: boolean; name: string | null; employee_no: string | null; is_new: boolean }
  location_id: number | null; site_id: number | null; company_source: string | null; department_candidates: number[]
  manager: { raw: string | null; status: string | null; user_id: number | null; user_name?: string; suggestions: Suggestion[] }
  fields: FieldRow[]; devices: DevicePlan[]; notes: string | null; monitor_without_serial: boolean
  issues: { kind: string; details?: Record<string, unknown> }[]
  blocking: string[]; warnings: string[]; unknown_labels: string[]; form: Record<string, string | null>
  same_person_as?: { file_id: number; filename: string; date: string | null }; same_person_files?: string[]
}
export interface FilePlan {
  records: RecordPlan[]; status: string; already_imported: { file_id: number; at: string | null; by: string | null } | null
  skipped_default?: boolean; sites?: string[]; columns_found?: string[]; missing?: { id: number; name: string | null; site: string | null; location: string | null }[]
}
export interface ImportFile {
  id: number; filename: string; kind: 'docx' | 'xlsx'; size: number; status: string; error: string | null; imported_at: string | null
  extracted: Record<string, any>[]; plan: FilePlan | null; decisions: Decisions
  summary: ImportSummary | null
}
export interface ImportSummary { users_created: number; users_updated: number; devices_created: number; devices_updated: number; issues: number; deactivated: number }
export interface Batch { id: number; status: string; created_at: string | null; created_by: string | null; files: ImportFile[]; summary: any }
export interface RecordDecision {
  skip?: boolean
  employee?: { mode: 'auto' | 'match' | 'new'; user_id?: number }
  edits?: Record<string, string>
  set_ids?: Record<string, number | null>
  choices?: Record<string, 'keep' | 'use'>
  devices?: Record<string, { choice?: string; edits?: Record<string, string>; choices?: Record<string, 'keep' | 'use'> }>
}
export interface Decisions { skip?: boolean; records?: Record<string, RecordDecision>; deactivate?: number[] }
export interface ConfirmResult { file_id: number; filename: string; status: string; message?: string; summary?: ImportSummary }

export const usePendingBatches = () =>
  useQuery({ queryKey: ['import', 'batches'], queryFn: () => api.get<{ id: number; created_at: string; created_by: string | null; files: number; pending: number }[]>('/import/batches').then(r => r.data) })
export const useImportHistory = () =>
  useQuery({ queryKey: ['import', 'history'], queryFn: () => api.get<{ id: number; batch_id: number; filename: string; kind: string; status: string; imported_at: string | null; by: string | null; error: string | null; summary: ImportSummary | null }[]>('/import/history').then(r => r.data) })

export const importApi = {
  preview: (files: File[]) => {
    const fd = new FormData()
    files.forEach(f => fd.append('files', f))
    return api.post<Batch>('/import/preview', fd, { timeout: UPLOAD_TIMEOUT }).then(r => r.data)
  },
  get: (id: number) => api.get<Batch>(`/import/${id}`).then(r => r.data),
  decide: (batchId: number, fileId: number, decisions: Decisions) =>
    api.patch<Batch>(`/import/${batchId}/files/${fileId}`, { decisions }).then(r => r.data),
  confirm: (batchId: number) =>
    api.post<{ results: ConfirmResult[]; batch: Batch }>(`/import/${batchId}/confirm`, undefined, { timeout: UPLOAD_TIMEOUT }).then(r => r.data),
  discard: (batchId: number) => api.post(`/import/${batchId}/discard`).then(r => r.data),
  fileDetail: (id: number) => api.get(`/import/files/${id}`).then(r => r.data),
  download: async (id: number, name: string) => {
    const r = await api.get(`/import/files/${id}/download`, { responseType: 'blob' })
    const url = URL.createObjectURL(r.data as Blob)
    const a = document.createElement('a')
    a.href = url; a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

// ── Users & Access ───────────────────────────────────────────────────────────
export interface CatalogModule { module: string; permissions: { key: string; label: string; label_ar: string }[] }
export interface AccessGroup { id: number; name: string; description: string | null; is_system: boolean; legacy_role: string | null; permissions: string[]; member_count: number }
export interface AccessUserRow {
  id: number; name: string; email: string; role: string; employee_no: string | null; title: string | null
  location_id: number | null; company_id: number | null; department_id: number | null; site_id: number | null
  group_ids: number[]; extra_count: number; computers: string[]; is_active: boolean; can_login: boolean
  is_shared_account: boolean; last_login: string | null
}
export interface AccessUserDetail {
  user: {
    id: number; name: string; email: string; role: string; employee_no: string | null; title: string | null
    location_id: number | null; company_id: number | null; department_id: number | null; manager_id: number | null
    manager_name: string | null; department_candidates: string[]; is_active: boolean; can_login: boolean
    is_shared_account: boolean; legacy_location: string | null; last_login: string | null; created_at: string | null
  }
  reports: { id: number; name: string }[]
  devices: { id: number; type: string | null; brand: string | null; model: string | null; serial_number: string | null; device_name: string | null; has_laptop: boolean; has_pc: boolean; cleared: boolean; location_id: number | null }[]
  group_ids: number[]
  extra_permissions: string[]
  effective: { permission: string; sources: string[] }[]
  audit: { id: number; action: string; before: any; after: any; actor: string | null; created_at: string | null }[]
}

export const usePermissionCatalog = () =>
  useQuery({ queryKey: ['access', 'catalog'], queryFn: () => api.get<CatalogModule[]>('/access/permissions').then(r => r.data), staleTime: 30 * 60_000 })
export const useAccessGroups = () =>
  useQuery({ queryKey: ['access', 'groups'], queryFn: () => api.get<AccessGroup[]>('/access/groups').then(r => r.data) })
export const useAccessUsers = () =>
  useQuery({ queryKey: ['access', 'users'], queryFn: () => api.get<AccessUserRow[]>('/access/users').then(r => r.data) })
export const useAccessUser = (id: number | null) =>
  useQuery({ queryKey: ['access', 'user', id], enabled: id != null, queryFn: () => api.get<AccessUserDetail>(`/access/users/${id}`).then(r => r.data) })

export function useAccessMutation<V>(fn: (v: V) => Promise<unknown>, okKey?: Parameters<typeof toast.success>[0]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => { if (okKey) toast.success(okKey) },
    onError: err => toast.error(errorMessage(err, 'access.failed')),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['access'] })
      qc.invalidateQueries({ queryKey: ['users'] })
      qc.invalidateQueries({ queryKey: ['devices'] })
    },
  })
}
