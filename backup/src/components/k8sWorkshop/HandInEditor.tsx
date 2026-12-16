import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { tags } from '@lezer/highlight';

const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.atom, tags.definition(tags.propertyName), tags.propertyName], color: '#F7B98F', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: '#9BE3C8' },
  { tag: tags.comment, color: '#8C8680', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.meta], color: '#FFE08A' },
]);

const look = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: '#0C0E14', color: '#F2F4F7' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.55' },
  '.cm-gutters': { backgroundColor: '#0C0E14', color: '#5C6170', border: 'none', paddingLeft: '8px' },
  '.cm-activeLine': { backgroundColor: '#FFFFFF08' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#C9CDD6' },
  '.cm-content': { padding: '12px 0' },
  '.cm-cursor': { borderLeftColor: '#F4A77C' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#F6C6A638' },
}, { dark: true });

interface HandInEditorProps {
  /** Changes when another file, or a fresh copy of this one, should be shown. */
  docKey: string;
  text: string;
  language: 'dockerfile' | 'yaml' | 'text';
  label: string;
  onChange: (text: string) => void;
  onSave: () => void;
}

export default function HandInEditor({ docKey, text, language, label, onChange, onSave }: HandInEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onChange, onSave });
  handlers.current = { onChange, onSave };
  const first = useRef(text);
  first.current = text;

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: first.current,
        extensions: [
          basicSetup,
          Prec.highest(keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { handlers.current.onSave(); return true; } }])),
          keymap.of([indentWithTab]),
          indentUnit.of('  '),
          look,
          syntaxHighlighting(highlight),
          language === 'yaml' ? StreamLanguage.define(yaml) : language === 'dockerfile' ? StreamLanguage.define(dockerFile) : [],
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.updateListener.of((u) => { if (u.docChanged) handlers.current.onChange(u.state.doc.toString()); }),
        ],
      }),
    });
    return () => view.destroy();
    // docKey decides when the editor starts over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, language, label]);

  return <div ref={host} className="h-full min-h-0" />;
}
