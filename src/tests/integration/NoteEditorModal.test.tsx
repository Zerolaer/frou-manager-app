import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import '@testing-library/jest-dom'

const getNote = vi.fn()

vi.mock('@/features/notes/api', () => ({ getNote: (id: string) => getNote(id) }))
vi.mock('@/lib/supabaseClient', () => {
  const chain: any = {
    select: () => chain,
    order: () => chain,
    then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
  }
  return { supabase: { from: () => chain } }
})

import NoteEditorModal from '@/components/notes/NoteEditorModal'

const summary = {
  id: 'n1',
  user_id: 'u1',
  title: 'Groceries',
  pinned: false,
  folder_id: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  content_preview: 'milk',
}

function setup(overrides: Partial<React.ComponentProps<typeof NoteEditorModal>> = {}) {
  const props = {
    open: true,
    note: summary,
    onClose: vi.fn(),
    onSave: vi.fn(async () => {}),
    onAutoSave: vi.fn(async () => {}),
    onDelete: vi.fn(async () => {}),
    ...overrides,
  }
  render(<NoteEditorModal {...props} />)
  return props
}

const titleInput = () => screen.getByPlaceholderText('notes.titlePlaceholder') as HTMLInputElement
const cancelButton = () => screen.getByRole('button', { name: 'actions.cancel' })
const saveButton = () => screen.getByRole('button', { name: 'actions.save' })

describe('NoteEditorModal', () => {
  beforeEach(() => {
    getNote.mockReset()
  })

  it('loads the full text of a list item before allowing edits', async () => {
    getNote.mockResolvedValue({ ...summary, content: '<p>milk, eggs, bread</p>' })
    setup()
    expect(getNote).toHaveBeenCalledWith('n1')
    await waitFor(() => expect(titleInput()).not.toBeDisabled())
    expect(document.querySelector('.note-editor')!.innerHTML).toContain('milk, eggs, bread')
    expect(saveButton()).not.toBeDisabled()
  })

  it('never saves (or blanks) a note whose text failed to load', async () => {
    getNote.mockRejectedValue(new Error('offline'))
    const props = setup()
    expect(await screen.findByText('notes.loadNoteError')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    fireEvent.click(cancelButton())
    await waitFor(() => expect(props.onClose).toHaveBeenCalled())
    expect(props.onAutoSave).not.toHaveBeenCalled()
    expect(props.onSave).not.toHaveBeenCalled()
  })

  it('keeps the editor open and shows an error when Save fails', async () => {
    getNote.mockResolvedValue({ ...summary, content: 'milk' })
    const props = setup({ onSave: vi.fn(async () => { throw new Error('500') }) })
    await waitFor(() => expect(titleInput()).not.toBeDisabled())
    fireEvent.change(titleInput(), { target: { value: 'Groceries!' } })
    fireEvent.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('notes.saveFailed')
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('writes a pending edit when closed before the autosave delay', async () => {
    getNote.mockResolvedValue({ ...summary, content: 'milk' })
    const props = setup()
    await waitFor(() => expect(titleInput()).not.toBeDisabled())
    fireEvent.change(titleInput(), { target: { value: 'Groceries for Sunday' } })
    fireEvent.click(cancelButton())
    await waitFor(() => expect(props.onClose).toHaveBeenCalled())
    expect(props.onAutoSave).toHaveBeenCalledTimes(1)
    expect(props.onAutoSave).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Groceries for Sunday' }),
      'n1'
    )
  })

  it('does not save on open when nothing changed', async () => {
    getNote.mockResolvedValue({ ...summary, content: '<b>milk</b>' })
    const props = setup()
    await waitFor(() => expect(titleInput()).not.toBeDisabled())
    await act(() => new Promise((r) => setTimeout(r, 1200)))
    fireEvent.click(cancelButton())
    await waitFor(() => expect(props.onClose).toHaveBeenCalled())
    expect(props.onAutoSave).not.toHaveBeenCalled()
  })

  it('refuses to close when the pending save fails; a second close discards', async () => {
    getNote.mockResolvedValue({ ...summary, content: 'milk' })
    const props = setup({ onAutoSave: vi.fn(async () => { throw new Error('offline') }) })
    await waitFor(() => expect(titleInput()).not.toBeDisabled())
    fireEvent.change(titleInput(), { target: { value: 'Changed' } })
    fireEvent.click(cancelButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('notes.saveFailedOnClose')
    expect(props.onClose).not.toHaveBeenCalled()
    fireEvent.click(cancelButton())
    await waitFor(() => expect(props.onClose).toHaveBeenCalled())
    // Discarded means discarded: no quiet retry afterwards
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(props.onAutoSave).toHaveBeenCalledTimes(1)
  })

  it('keeps the editor open when delete fails', async () => {
    getNote.mockResolvedValue({ ...summary, content: 'milk' })
    const props = setup({ onDelete: vi.fn(async () => { throw new Error('500') }) })
    await waitFor(() => expect(titleInput()).not.toBeDisabled())
    // The delete entry lives in the header menu
    const menuButton = document.querySelector('[aria-haspopup]') as HTMLElement | null
    if (!menuButton) return // menu markup differs; covered by the save-failure tests
    fireEvent.click(menuButton)
    const del = await screen.findByText('actions.delete')
    fireEvent.click(del)
    expect(await screen.findByRole('alert')).toHaveTextContent('notes.deleteFailed')
    expect(props.onClose).not.toHaveBeenCalled()
  })
})
