// Company structure (sites > locations, companies, departments) and lookups
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from './api'
import type { Device } from './types'

export interface StructSite { id: number; name: string; code: string | null }
export interface StructLocation { id: number; site_id: number; name: string; city: string | null; legacy_names: string[]; user_count: number }
export interface StructCompany { id: number; code: string; name: string; parent_id: number | null; aliases: string[] }
export interface StructDepartment { id: number; site_id: number; name: string; name_ar: string | null; default_location_id: number | null; head_user_id: number | null }
export interface Structure { sites: StructSite[]; locations: StructLocation[]; companies: StructCompany[]; departments: StructDepartment[] }

const EMPTY: Structure = { sites: [], locations: [], companies: [], departments: [] }

export const useStructure = () =>
  useQuery({ queryKey: ['structure'], queryFn: () => api.get<Structure>('/structure').then(r => r.data), staleTime: 5 * 60_000 })

export interface StructureIndex {
  data: Structure
  site: Map<number, StructSite>
  location: Map<number, StructLocation>
  company: Map<number, StructCompany>
  department: Map<number, StructDepartment>
  /** location id from a device (its own id, else its legacy text such as "HO-6TH") */
  deviceLocation: (d: Device) => number | null
  siteName: (id: number | null | undefined) => string | null
  locationLabel: (id: number | null | undefined) => string | null
  deptLabel: (id: number | null | undefined, lang: string) => string | null
}

export function useStructureIndex(): StructureIndex {
  const { data = EMPTY } = useStructure()
  return useMemo(() => {
    const site = new Map(data.sites.map(s => [s.id, s]))
    const location = new Map(data.locations.map(l => [l.id, l]))
    const company = new Map(data.companies.map(c => [c.id, c]))
    const department = new Map(data.departments.map(d => [d.id, d]))
    const byLegacy = new Map<string, number>()
    for (const l of data.locations) for (const n of [l.name, ...l.legacy_names]) byLegacy.set(n.trim().toLowerCase(), l.id)
    return {
      data, site, location, company, department,
      deviceLocation: d => d.location_id ?? d.assigned_user?.location_id ?? (d.location ? byLegacy.get(d.location.trim().toLowerCase()) ?? null : null),
      siteName: id => (id != null ? site.get(id)?.name ?? null : null),
      locationLabel: id => {
        const l = id != null ? location.get(id) : undefined
        return l ? `${site.get(l.site_id)?.code ?? ''} · ${l.name}`.replace(/^ · /, '') : null
      },
      deptLabel: (id, lang) => {
        const d = id != null ? department.get(id) : undefined
        return d ? (lang === 'ar' && d.name_ar ? d.name_ar : d.name) : null
      },
    }
  }, [data])
}
