/* src/components/notes/NoteEditorModal.tsx */
import { logger } from '@/lib/monitoring'
import { sanitizeRichTextHtml } from '@/lib/dataValidation'
import React, { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import SideModal from '@/components/ui/SideModal'
import { ModalField, ModalInput } from '@/components/ui/ModalForm'
import { ModalButton } from '@/components/ui/ModalSystem'
import Dropdown from '@/components/ui/Dropdown'
import CoreMenu from '@/components/ui/CoreMenu'
import { Bold, Italic, Strikethrough, Underline as UnderlineIcon, List, ListOrdered } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { hasFullContent, type Note, type NoteSummary } from '@/features/notes/types';
import { getNote } from '@/features/notes/api';
import { createDebouncedTask, type DebouncedTask } from '@/lib/debouncedTask';
import { usePageHide } from '@/hooks/usePageHide';

type Folder = {
  id: string
  name: string
  color?: string
}

type Props = {
  open: boolean;
  note: NoteSummary | null;
  onClose: () => void;
  /** Must throw when the save failed: the editor then stays open and says so. */
  onSave: (draft: Partial<Note>, id?: string) => Promise<void>;
  /** Must throw when the save failed. */
  onAutoSave?: (draft: Partial<Note>, id?: string) => Promise<void>;
  /** Must throw when the delete failed. */
  onDelete?: (id: string) => Promise<void>;
};

type Values = { title: string; content: string; folderId: string };

const AUTOSAVE_DELAY_MS = 1000;

const sameValues = (a: Values, b: Values) =>
  a.title === b.title && a.content === b.content && a.folderId === b.folderId;

export default function NoteEditorModal({ open, note, onClose, onSave, onAutoSave, onDelete }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(note?.title ?? '');
  const [content, setContent] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  /** Full content of an existing note is fetched on open; editing waits for it. */
  const [contentStatus, setContentStatus] = useState<'ready' | 'loading' | 'error'>('ready');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLDivElement>(null);

  // Latest values for the debounced save, which runs outside render
  const titleRef = useRef(title);
  titleRef.current = title;
  const contentRef = useRef(content);
  contentRef.current = content;
  const folderIdRef = useRef(folderId);
  folderIdRef.current = folderId;
  const noteIdRef = useRef<string | undefined>(note?.id);
  const contentStatusRef = useRef(contentStatus);
  contentStatusRef.current = contentStatus;
  const saveFnRef = useRef(onAutoSave || onSave);
  saveFnRef.current = onAutoSave || onSave;
  /** What the server has, and what is on its way there. */
  const lastSavedRef = useRef<Values>({ title: '', content: '', folderId: '' });
  const lastQueuedRef = useRef<Values>(lastSavedRef.current);
  /** Set after a close was refused because saving failed; a second close discards. */
  const closeRefusedRef = useRef(false);

  const readCurrent = (): Values => ({
    title: titleRef.current,
    content: sanitizeRichTextHtml(textareaRef.current?.innerHTML ?? contentRef.current),
    folderId: folderIdRef.current,
  });

  const saverRef = useRef<DebouncedTask | null>(null);
  if (!saverRef.current) {
    saverRef.current = createDebouncedTask(() => {
      const id = noteIdRef.current;
      if (!id || contentStatusRef.current !== 'ready') return;
      const values = readCurrent();
      if (sameValues(values, lastQueuedRef.current)) return;
      lastQueuedRef.current = values;
      const save = saveFnRef.current;
      return async () => {
        setSaveState('saving');
        try {
          await save({ title: values.title, content: values.content, folder_id: values.folderId || null }, id);
          if (noteIdRef.current === id) lastSavedRef.current = values;
          setSaveState('idle');
        } catch (error) {
          logger.error('Auto-save failed:', error);
          // Let the next attempt (a new edit, close, page hide) retry these values
          if (noteIdRef.current === id && sameValues(lastQueuedRef.current, values)) {
            lastQueuedRef.current = lastSavedRef.current;
          }
          setSaveState('error');
          throw error;
        }
      };
    }, AUTOSAVE_DELAY_MS);
  }
  const saver = saverRef.current;

  /** Puts content into the editor and makes it the saved baseline (as the browser serializes it). */
  const applyLoaded = (values: { title: string; content: string; folderId: string }) => {
    setTitle(values.title);
    setFolderId(values.folderId);
    setContent(values.content);
    const setBaseline = () => {
      let html = values.content;
      if (textareaRef.current) {
        textareaRef.current.innerHTML = sanitizeRichTextHtml(values.content);
        html = textareaRef.current.innerHTML;
      }
      const baseline = { title: values.title, content: sanitizeRichTextHtml(html), folderId: values.folderId };
      lastSavedRef.current = baseline;
      lastQueuedRef.current = baseline;
    };
    setBaseline();
    // The editor element may mount a tick after `open` flips
    setTimeout(setBaseline, 0);
  };

  // Formatting functions
  const applyFormat = (command: string, value?: string) => {
    const editor = textareaRef.current;
    if (!editor) return;
    
    editor.focus();
    document.execCommand(command, false, value);
    
    // Update content from contenteditable
    setContent(editor.innerHTML);
  };

  const insertList = (type: 'ordered' | 'unordered') => {
    const editor = textareaRef.current;
    if (!editor) return;
    
    editor.focus();
    
    // Ensure we have a selection - if not, create one at the end
    let selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    
    if (type === 'ordered') {
      document.execCommand('insertOrderedList', false);
    } else {
      document.execCommand('insertUnorderedList', false);
    }
    
    setContent(editor.innerHTML);
  };

  // Load folders
  useEffect(() => {
    if (!open) return;
    
    const loadFolders = async () => {
      try {
        const { data, error } = await supabase
          .from('notes_folders')
          .select('id, name, color')
          .order('position', { ascending: true })
          .order('created_at', { ascending: true });
        
        if (!error && data) {
          setFolders(data);
        }
      } catch (error) {
        logger.error('Error loading folders:', error);
      }
    };
    
    loadFolders();
  }, [open]);

  // Open a note: show it at once if we have its text, otherwise fetch the full text first.
  // Nothing is saved until it is loaded, so a slow or failed load can't blank the note.
  useEffect(() => {
    if (!open) return;
    noteIdRef.current = note?.id;
    closeRefusedRef.current = false;
    setErrorMessage(null);
    setSaveState('idle');

    if (!note) {
      setContentStatus('ready');
      applyLoaded({ title: '', content: '', folderId: '' });
      return;
    }
    if (hasFullContent(note)) {
      setContentStatus('ready');
      applyLoaded({ title: note.title ?? '', content: note.content, folderId: note.folder_id ?? '' });
      return;
    }

    let cancelled = false;
    setContentStatus('loading');
    applyLoaded({ title: note.title ?? '', content: '', folderId: note.folder_id ?? '' });
    getNote(note.id)
      .then((full) => {
        if (cancelled) return;
        applyLoaded({ title: full.title ?? '', content: full.content ?? '', folderId: full.folder_id ?? '' });
        setContentStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        logger.error('Error loading note content:', error);
        setContentStatus('error');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- applyLoaded only touches refs and setters
  }, [note, open]);

  // Debounced autosave of an existing note
  useEffect(() => {
    if (!open || !note?.id || contentStatus !== 'ready') return;
    if (sameValues(readCurrent(), lastQueuedRef.current)) return;
    saver.schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readCurrent reads refs
  }, [title, content, folderId, open, note?.id, contentStatus, saver]);

  // Closed from outside, or unmounted: write what's pending instead of dropping it
  useEffect(() => {
    if (open) return;
    saver.flush().catch(() => {});
  }, [open, saver]);
  useEffect(() => () => {
    saver.flush().catch(() => {});
  }, [saver]);
  // Tab closed / app backgrounded: start the save while we still can
  usePageHide(() => {
    saver.flush().catch(() => {});
  }, open);

  async function requestClose() {
    if (closeRefusedRef.current) {
      // Second close after a failed save: the user chose to discard, so the close/unmount
      // flush must not quietly retry it
      saver.cancel();
      lastQueuedRef.current = readCurrent();
      onClose();
      return;
    }
    try {
      await saver.flush();
    } catch {
      closeRefusedRef.current = true;
      setErrorMessage(t('notes.saveFailedOnClose'));
      return;
    }
    onClose();
  }

  async function handleSave() {
    setLoading(true);
    setErrorMessage(null);
    try {
      // Explicit save replaces any waiting autosave; let a running one finish first
      saver.cancel();
      await saver.flush().catch(() => {});
      const values = readCurrent();
      await onSave({
        title: values.title,
        content: values.content,
        folder_id: values.folderId || null
      }, note?.id);
      lastSavedRef.current = values;
      lastQueuedRef.current = values;
      setSaveState('idle');
      onClose();
    } catch (error) {
      logger.error('Error saving note:', error);
      setErrorMessage(t('notes.saveFailed'));
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    if (!note?.id || !onDelete) return;
    
    setDeleteLoading(true);
    setErrorMessage(null);
    saver.cancel();
    try {
      await onDelete(note.id);
      // Nothing left to save for a deleted note
      noteIdRef.current = undefined;
      onClose();
    } catch (error) {
      logger.error('Error deleting note:', error);
      setErrorMessage(t('notes.deleteFailed'));
    } finally {
      setDeleteLoading(false);
    }
  }

  async function handleDuplicate() {
    if (!note || contentStatus !== 'ready') return;
    setErrorMessage(null);
    try {
      const values = readCurrent();
      await onSave({
        title: `${values.title} (${t('notes.copy')})`,
        content: values.content,
        folder_id: values.folderId || null,
        pinned: false
      });
      await requestClose();
    } catch (error) {
      logger.error('Duplicate failed:', error);
      setErrorMessage(t('notes.saveFailed'));
    }
  }

  const editable = contentStatus === 'ready';

  return (
    <SideModal
      open={open}
      onClose={requestClose}
      title={note ? t('notes.editNote') : t('notes.newNote')}
      showCloseButton={false}
      noPadding={true}
      footer={
        <div className="flex gap-3">
          <ModalButton
            variant="secondary"
            onClick={requestClose}
            className="flex-1"
          >
            {t('actions.cancel')}
          </ModalButton>
          <ModalButton
            variant="primary"
            onClick={handleSave}
            loading={loading}
            disabled={!title.trim() || !editable || deleteLoading}
            className="flex-1"
          >
            {note ? t('actions.save') : t('actions.create')}
          </ModalButton>
        </div>
      }
      rightContent={
        note?.id && onDelete ? (
          <div ref={menuRef}>
            <CoreMenu
              options={[
                { value: 'duplicate', label: t('notes.duplicate') },
                { value: 'delete', label: t('actions.delete'), destructive: true },
              ]}
              onSelect={(value) => {
                if (value === 'duplicate') {
                  handleDuplicate();
                }
                if (value === 'delete') {
                  handleDelete();
                }
              }}
            />
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col h-full overflow-hidden">
        <div className="px-6 py-4 space-y-4 flex-shrink-0">
        {/* Статус сохранения и информация */}
          <div className="flex items-center justify-between text-sm text-gray-500">
          <div>
            {note?.updated_at && (
              <span>{t('notes.updatedAt', { date: new Date(note.updated_at).toLocaleString() })}</span>
            )}
          </div>
          <div>
            {saveState === 'saving' && (
              <span className="text-blue-500">{t('notes.saving')}</span>
            )}
            {saveState === 'error' && (
              <span className="text-red-600" role="status">{t('notes.notSaved')}</span>
            )}
          </div>
        </div>

          {errorMessage && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
        <ModalField label={t('notes.noteTitle')} required>
          <ModalInput
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('notes.titlePlaceholder')}
            disabled={!editable}
            autoFocus
          />
        </ModalField>

        <ModalField label={t('notes.folder')}>
          <Dropdown
            options={[
              { value: '', label: t('notes.noFolder') },
              ...folders.map(f => ({ value: f.id, label: f.name }))
            ]}
            value={folderId}
            onChange={(value) => setFolderId(String(value))}
            placeholder={t('notes.selectFolder')}
            className="w-full"
            buttonClassName="w-full justify-between"
          />
        </ModalField>
          </div>
        </div>
        
        <div className="flex-1 flex flex-col px-6 pb-4 min-h-0 overflow-hidden">
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('notes.contentLabel')}</label>
          {contentStatus === 'loading' && (
            <div className="text-sm text-gray-500 mb-2" role="status">{t('notes.loadingNote')}</div>
          )}
          {contentStatus === 'error' && (
            <div className="rounded-lg bg-red-50 px-3 py-2 mb-2 text-sm text-red-700" role="alert">{t('notes.loadNoteError')}</div>
          )}
          
          <div className="flex-1 flex flex-col border rounded-xl bg-white transition-all duration-200 hover:bg-gray-50 focus-within:ring-2 focus-within:ring-gray-500 focus-within:ring-offset-2 overflow-hidden" style={{ borderColor: '#E5E7EB' }}>
            {/* Formatting toolbar */}
            <div className="flex items-center gap-1 px-3 py-2 border-b border-gray-200 bg-gray-50 flex-shrink-0">
              <button
                type="button"
                onClick={() => applyFormat('bold')}
                className="p-1.5 hover:bg-white rounded transition-colors"
                title="Bold"
              >
                <Bold className="w-4 h-4 text-gray-700" />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('italic')}
                className="p-1.5 hover:bg-white rounded transition-colors"
                title="Italic"
              >
                <Italic className="w-4 h-4 text-gray-700" />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('strikeThrough')}
                className="p-1.5 hover:bg-white rounded transition-colors"
                title="Strikethrough"
              >
                <Strikethrough className="w-4 h-4 text-gray-700" />
              </button>
              <button
                type="button"
                onClick={() => applyFormat('underline')}
                className="p-1.5 hover:bg-white rounded transition-colors"
                title="Underline"
              >
                <UnderlineIcon className="w-4 h-4 text-gray-700" />
              </button>
              <div className="w-px h-4 bg-gray-300 mx-1" />
              <button
                type="button"
                onClick={() => insertList('unordered')}
                className="p-1.5 hover:bg-white rounded transition-colors"
                title="Bullet list"
              >
                <List className="w-4 h-4 text-gray-700" />
              </button>
              <button
                type="button"
                onClick={() => insertList('ordered')}
                className="p-1.5 hover:bg-white rounded transition-colors"
                title="Numbered list"
              >
                <ListOrdered className="w-4 h-4 text-gray-700" />
              </button>
            </div>
            
            <div
              key={note?.id || 'new'}
              ref={textareaRef}
              contentEditable={editable}
              aria-busy={contentStatus === 'loading'}
              onInput={(e) => setContent(e.currentTarget.innerHTML)}
              onBlur={(e) => setContent(e.currentTarget.innerHTML)}
              onClick={(e) => {
                // If empty, ensure cursor is placed in the editor
                const editor = e.currentTarget;
                if (editor.innerHTML === '' || editor.innerHTML === '<br>') {
                  editor.focus();
                  const selection = window.getSelection();
                  const range = document.createRange();
                  range.selectNodeContents(editor);
                  range.collapse(false);
                  selection?.removeAllRanges();
                  selection?.addRange(range);
                }
              }}
              data-placeholder={t('notes.contentPlaceholder')}
              className="flex-1 w-full px-4 py-3 bg-transparent text-gray-700 outline-none overflow-y-auto note-editor"
              style={{ 
                minHeight: '100px',
                whiteSpace: 'pre-wrap',
                wordWrap: 'break-word'
              }}
              suppressContentEditableWarning
            />
          </div>
        </div>
      </div>
    </SideModal>
  );
}