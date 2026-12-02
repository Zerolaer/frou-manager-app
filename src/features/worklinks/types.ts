export type WorklinkGroup = {
  id: string
  user_id: string
  name: string
  color: string | null
  position: number | null
  created_at: string
}

export type Worklink = {
  id: string
  user_id: string
  group_id: string | null
  title: string
  url: string
  pinned: boolean
  position: number | null
  open_count: number
  last_opened_at: string | null
  created_at: string
  updated_at: string
}
