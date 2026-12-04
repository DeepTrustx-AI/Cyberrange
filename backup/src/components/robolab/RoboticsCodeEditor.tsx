import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { python } from '@codemirror/lang-python';
import {
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Save,
  Wand2,
} from 'lucide-react';
import type { RobolabModuleCode } from './types';
import { ROBOLAB_ALLOWED_FILES } from './types';
import {
  isValidRobolabEditorPath,
  MAX_EDITOR_BYTES,
  normalizeRobolabText,
  readRobolabDraft,
  tidyRobolabIndentation,
  utf8ByteLength,
  writeRobolabDraft,
} from './api';

const darkHighlight = HighlightStyle.define([
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
    ],
    color: '#93C5FD',
    fontWeight: '600',
  },
  { tag: [tags.string, tags.special(tags.string)], color: '#9BE3C8' },
  { tag: tags.comment, color: '#838690', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null], color: '#FFE08A' },
  {
    tag: [
      tags.function(tags.definition(tags.variableName)),
      tags.function(tags.variableName),
    ],
    color: '#F6C6A6',
  },
  { tag: [tags.className, tags.definition(tags.className)], color: '#B7DCF5' },
  { tag: [tags.self, tags.special(tags.variableName)], color: '#FDBA74' },
  {
    tag: [tags.variableName, tags.propertyName, tags.operator, tags.punctuation],
    color: '#E5E7EB',
  },
]);

const editorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      fontSize: '13px',
      backgroundColor: '#11100F',
      color: '#F2F4F7',
    },
    '.cm-scroller': {
      fontFamily:
        '"JetBrains Mono Variable", "JetBrains Mono", Menlo, Monaco, Consolas, monospace',
      lineHeight: '1.5',
    },
    '.cm-gutters': {
      backgroundColor: '#11100F',
      color: '#6C6660',
      border: 'none',
      paddingLeft: '8px',
    },
    '.cm-activeLine': { backgroundColor: '#FFFFFF08' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#C9CDD6' },
    '.cm-content': { padding: '10px 0' },
    '.cm-cursor': { borderLeftColor: '#9BE3C8' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: '#F6C6A638',
    },
  },
  { dark: true },
);

export interface RoboticsCodeEditorProps {
  labCode: RobolabModuleCode;
  userId: number | null;
  selectedFile: string;
  onSelectFile: (relPath: string) => void;
  terminalConnected: boolean;
  isGrading: boolean;
  isFrozen: boolean;
  canExpandEditor: boolean;
  onExpandEditor: () => void;
  isEditorExpanded: boolean;
  onRestoreEditor: () => void;
  onLoadFileFromSeat: (relPath: string) => Promise<string | null>;
  onSaveFileToSeat: (relPath: string, text: string) => Promise<'saved' | 'failed' | 'timeout'>;
}

export const RoboticsCodeEditor: React.FC<RoboticsCodeEditorProps> = ({
  labCode,
  userId,
  selectedFile,
  onSelectFile,
  terminalConnected,
  isGrading,
  isFrozen,
  canExpandEditor,
  onExpandEditor,
  isEditorExpanded,
  onRestoreEditor,
  onLoadFileFromSeat,
  onSaveFileToSeat,
}) => {
  const allowedFiles = useMemo(() => ROBOLAB_ALLOWED_FILES[labCode], [labCode]);
  const activeFile = allowedFiles.includes(selectedFile) ? selectedFile : allowedFiles[0];

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const mountedRef = useRef<boolean>(true);
  const loadSeqRef = useRef<number>(0);
  const saveSeqRef = useRef<number>(0);
  const savingRef = useRef<boolean>(false);
  const dirtyRef = useRef<boolean>(false);
  const editCountRef = useRef<number>(0);
  const prevFileKeyRef = useRef<string>('');
  const loadingFileKeyRef = useRef<string>('');
  const loadedSeatKeyRef = useRef<string>('');
  const terminalConnectedRef = useRef<boolean>(terminalConnected);
  const isGradingRef = useRef<boolean>(isGrading);
  const isFrozenRef = useRef<boolean>(isFrozen);
  const onLoadFileRef = useRef(onLoadFileFromSeat);

  terminalConnectedRef.current = terminalConnected;
  isGradingRef.current = isGrading;
  isFrozenRef.current = isFrozen;
  onLoadFileRef.current = onLoadFileFromSeat;

  const [docSeed, setDocSeed] = useState<{ key: string; text: string }>({
    key: '',
    text: '',
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [restoredDraftNotice, setRestoredDraftNotice] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string>('');
  const [statusTone, setStatusTone] = useState<'neutral' | 'ok' | 'warn'>('neutral');
  const [cursor, setCursor] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [byteCount, setByteCount] = useState<number>(0);

  dirtyRef.current = dirty;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      saveSeqRef.current += 1;
      prevFileKeyRef.current = '';
      loadingFileKeyRef.current = '';
      loadedSeatKeyRef.current = '';
      savingRef.current = false;
    };
  }, []);

  const loadSelectedFile = useCallback(
    async (explicitReload = false) => {
      if (!isValidRobolabEditorPath(labCode, activeFile)) return;
      const fileKey = `${labCode}:${activeFile}`;
      const seq = ++loadSeqRef.current;
      const editsAtStart = editCountRef.current;
      loadingFileKeyRef.current = fileKey;
      setLoading(true);
      setStatusNote('');
      setStatusTone('neutral');

      const draft = readRobolabDraft(userId, labCode, activeFile);
      let fromSeat: string | null = null;
      try {
        if (terminalConnectedRef.current && !isGradingRef.current && !isFrozenRef.current) {
          fromSeat = await onLoadFileRef.current(activeFile);
        }
      } catch {
        fromSeat = null;
      } finally {
        if (seq === loadSeqRef.current) {
          if (loadingFileKeyRef.current === fileKey) {
            loadingFileKeyRef.current = '';
          }
          if (mountedRef.current) {
            setLoading(false);
          }
        }
      }
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      if (
        !explicitReload &&
        editCountRef.current !== editsAtStart &&
        prevFileKeyRef.current === fileKey &&
        viewRef.current
      ) {
        setStatusNote('Kept your edits. The file in ~/labs was not reloaded over them.');
        setStatusTone('warn');
        return;
      }

      let initial = '';
      if (fromSeat !== null) {
        loadedSeatKeyRef.current = fileKey;
        const seatText = normalizeRobolabText(fromSeat);
        const draftText = draft !== null ? normalizeRobolabText(draft) : null;
        if (!explicitReload && draftText !== null && draftText !== seatText) {
          initial = draftText;
          setRestoredDraftNotice(true);
          setStatusNote('Restored unsaved draft from this browser. Save to write into ~/labs or reload from seat.');
          setStatusTone('warn');
          setDirty(true);
          dirtyRef.current = true;
        } else {
          initial = seatText;
          setRestoredDraftNotice(false);
          if (explicitReload && draftText !== null && draftText !== seatText) {
            writeRobolabDraft(userId, labCode, activeFile, seatText);
            setStatusNote('Loaded latest seat file. Unsaved local edits were replaced on reload.');
            setStatusTone('neutral');
          }
          setDirty(false);
          dirtyRef.current = false;
        }
      } else if (draft !== null) {
        initial = normalizeRobolabText(draft);
        setRestoredDraftNotice(true);
        setStatusNote(
          isGradingRef.current
            ? 'Showing saved local draft while Kavach-3 grades.'
            : 'Seat shell is offline or busy: showing your local draft.',
        );
        setStatusTone('warn');
        setDirty(true);
        dirtyRef.current = true;
      } else {
        initial = '';
        setRestoredDraftNotice(false);
        setStatusNote(
          terminalConnectedRef.current
            ? 'File is empty or could not be read yet.'
            : 'Connect seat shell to load starter file from workspace.',
        );
        setStatusTone('warn');
        setDirty(false);
        dirtyRef.current = false;
      }

      setByteCount(utf8ByteLength(initial));
      setDocSeed({ key: `${userId ?? 'guest'}:${fileKey}:${seq}`, text: initial });
      setLoading(false);
    },
    [activeFile, labCode, userId],
  );

  useEffect(() => {
    const fileKey = `${labCode}:${activeFile}`;
    if (prevFileKeyRef.current !== fileKey) {
      prevFileKeyRef.current = fileKey;
      saveSeqRef.current += 1;
      loadedSeatKeyRef.current = '';
      loadingFileKeyRef.current = '';
      dirtyRef.current = false;
      setRestoredDraftNotice(false);
      void loadSelectedFile(false);
      return;
    }
    if (
      terminalConnected &&
      !isGrading &&
      !isFrozen &&
      !dirtyRef.current &&
      loadedSeatKeyRef.current !== fileKey &&
      loadingFileKeyRef.current !== fileKey
    ) {
      void loadSelectedFile(false);
    }
  }, [activeFile, isFrozen, isGrading, labCode, loadSelectedFile, terminalConnected]);

  const seedReady =
    docSeed.key.startsWith(`${userId ?? 'guest'}:${labCode}:${activeFile}:`);

  const handleSave = useCallback(async () => {
    if (savingRef.current || saving || isGrading || isFrozen || !seedReady) return;
    if (!isValidRobolabEditorPath(labCode, activeFile)) return;
    const view = viewRef.current;
    if (!view) return;

    const raw = view.state.doc.toString();
    const isPy = activeFile.endsWith('.py');
    const finalText = isPy ? tidyRobolabIndentation(raw) : normalizeRobolabText(raw);
    const bytes = utf8ByteLength(finalText);
    if (bytes > MAX_EDITOR_BYTES) {
      setStatusNote('File exceeds 256 KiB safety cap. Trim output before saving.');
      setStatusTone('warn');
      return;
    }

    if (finalText !== raw) {
      view.dispatch({ changes: { from: 0, to: raw.length, insert: finalText } });
    }
    writeRobolabDraft(userId, labCode, activeFile, finalText);

    if (!terminalConnected) {
      setStatusNote('Saved locally. Connect seat shell to write into ~/labs.');
      setStatusTone('warn');
      return;
    }

    const saveSeq = ++saveSeqRef.current;
    savingRef.current = true;
    setSaving(true);
    setStatusNote('Saving paced chunks to workspace...');
    setStatusTone('neutral');
    try {
      const result = await onSaveFileToSeat(activeFile, finalText);
      if (!mountedRef.current || saveSeq !== saveSeqRef.current) return;

      if (result === 'saved') {
        const nowText = viewRef.current?.state.doc.toString();
        if (nowText === finalText) {
          setDirty(false);
          dirtyRef.current = false;
          setRestoredDraftNotice(false);
          setStatusNote(`Saved ~/${activeFile} at ${new Date().toLocaleTimeString()}`);
          setStatusTone('ok');
        } else {
          setStatusNote('Saved an earlier version. You kept typing, so save again.');
          setStatusTone('warn');
        }
      } else if (result === 'failed') {
        setStatusNote('Could not write file in workspace. Check folder permissions; draft kept.');
        setStatusTone('warn');
      } else {
        setStatusNote('Terminal did not respond in time (is a command running?). Local draft kept.');
        setStatusTone('warn');
      }
    } finally {
      savingRef.current = false;
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  }, [
    activeFile,
    isFrozen,
    isGrading,
    labCode,
    onSaveFileToSeat,
    saving,
    seedReady,
    terminalConnected,
    userId,
  ]);

  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  }, [handleSave]);

  useEffect(() => {
    if (!hostRef.current) return;
    const isPy = activeFile.endsWith('.py');
    const extensions = [
      basicSetup,
      ...(isPy ? [python()] : []),
      syntaxHighlighting(darkHighlight),
      indentUnit.of('    '),
      EditorState.tabSize.of(4),
      keymap.of([indentWithTab]),
      Prec.highest(
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              void saveRef.current();
              return true;
            },
          },
        ]),
      ),
      editorTheme,
      EditorState.readOnly.of(!seedReady),
      EditorView.editable.of(seedReady),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          editCountRef.current += 1;
          const text = update.state.doc.toString();
          setDirty(true);
          setByteCount(utf8ByteLength(text));
          writeRobolabDraft(userId, labCode, activeFile, text);
        }
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          setCursor({ line: line.number, col: head - line.from + 1 });
        }
      }),
    ];

    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: docSeed.text,
        extensions,
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [activeFile, docSeed, labCode, seedReady, userId]);

  const handleTidy = () => {
    const view = viewRef.current;
    if (!view) return;
    const next = tidyRobolabIndentation(view.state.doc.toString());
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    view.focus();
  };

  const saveDisabled =
    saving || isGrading || isFrozen || !seedReady || byteCount > MAX_EDITOR_BYTES;

  return (
    <div
      style={{ colorScheme: 'only dark' }}
      className="flex min-h-0 flex-1 flex-col bg-[#11100F] text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2724] bg-[#191716] px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="robolab-editor-file" className="sr-only">
            Workspace file
          </label>
          <select
            id="robolab-editor-file"
            value={activeFile}
            onChange={(e) => onSelectFile(e.target.value)}
            className="max-w-[230px] rounded-lg border border-[#38332F] bg-[#11100F] px-2 py-1 font-mono text-xs text-slate-100 focus:border-[#F6C6A6] focus:outline-none"
          >
            {allowedFiles.map((file) => (
              <option key={file} value={file}>
                ~/{file}
              </option>
            ))}
          </select>
          {dirty && (
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-200">
              Unsaved
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {canExpandEditor && (
            <button
              type="button"
              onClick={onExpandEditor}
              title="Expand editor full height (Alt+3)"
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15"
            >
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Expand</span>
            </button>
          )}
          {isEditorExpanded && (
            <button
              type="button"
              onClick={onRestoreEditor}
              title="Back to the split view with 3D (Alt+2)"
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15"
            >
              <Minimize2 className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Collapse</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSelectedFile(true)}
            disabled={loading || isGrading || isFrozen}
            title="Reload file from seat workspace"
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15 disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden lg:inline">Reload</span>
          </button>
          <button
            type="button"
            onClick={handleTidy}
            title="Convert tabs to four spaces and strip trailing whitespace"
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15"
          >
            <Wand2 className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Tidy indentation</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saveDisabled}
            title={
              isGrading
                ? 'Save paused while Kavach-3 grades (draft preserved locally)'
                : isFrozen
                  ? 'Resume seat to write changes to workspace'
                  : 'Save to seat workspace (Ctrl+S)'
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F6C6A6] px-3 py-1 text-xs font-semibold text-[#1A1614] transition-colors hover:bg-[#f2b890] disabled:opacity-45"
          >
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{saving ? 'Saving...' : 'Save'}</span>
            {!saving && (
              <kbd className="hidden rounded bg-[#1A1614]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1A1614] sm:inline">
                Ctrl+S
              </kbd>
            )}
          </button>
        </div>
      </div>

      {restoredDraftNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2724] bg-[#211D1B] px-3 py-1.5 text-xs text-[#FFE08A]"
        >
          <span>Restored unsaved draft from this browser.</span>
          <button
            type="button"
            onClick={() => void loadSelectedFile(true)}
            disabled={loading || isGrading || isFrozen || !terminalConnected}
            className="inline-flex items-center gap-1 rounded-full border border-[#F6C6A6]/40 bg-white/10 px-2.5 py-0.5 font-semibold text-slate-100 transition-colors hover:bg-white/20 disabled:opacity-45"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Reload from seat</span>
          </button>
        </div>
      )}

      <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden" />

      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-[#2B2724] bg-[#191716] px-3 text-xs text-slate-400">
        <span className="tabular shrink-0">
          Ln {cursor.line}, Col {cursor.col} · {(byteCount / 1024).toFixed(1)} KiB
        </span>
        <span
          role="status"
          className={`truncate ${
            statusTone === 'ok'
              ? 'text-[#9BE3C8]'
              : statusTone === 'warn'
                ? 'text-[#FFE08A]'
                : 'text-slate-300'
          }`}
        >
          {isGrading
            ? 'Save paused during grading: your local draft is safe.'
            : !terminalConnected && !isFrozen
              ? 'Launch your seat to sync live starter files; local drafts stay saved.'
              : statusNote}
        </span>
      </div>
    </div>
  );
};
