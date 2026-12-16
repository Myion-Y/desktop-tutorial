import { Extension } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import TextStyle from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, CheckSquare, List, Strikethrough, Type, Underline as UnderlineIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { ALLOWED_FONT_SIZES, normalizeFontSize } from '../shared/memoUtils';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}

const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() {
    return { types: ['textStyle'] };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

interface MemoEditorProps {
  memoId: string;
  contentHtml: string;
  fontSize: number;
  onChangeHtml: (html: string) => void;
  onChangeFontSize: (fontSize: number) => void;
  placeholder?: string;
  footerRight?: React.ReactNode;
}

export function MemoEditor({
  memoId,
  contentHtml,
  fontSize,
  onChangeHtml,
  onChangeFontSize,
  placeholder = '여기에 메모를 입력하세요...',
  footerRight,
}: MemoEditorProps) {
  const lastEmittedRef = useRef<string>(contentHtml);
  const memoIdRef = useRef<string>(memoId);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
      }),
      Underline,
      TextStyle,
      FontSize,
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: contentHtml || '<p></p>',
    editorProps: {
      attributes: {
        class: 'memo-tiptap',
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastEmittedRef.current = html;
      onChangeHtml(html);
    },
  });

  // Sync external updates (e.g. from Google Drive or another window) safely without resetting IME
  useEffect(() => {
    if (!editor) return;
    if (memoIdRef.current !== memoId) {
      memoIdRef.current = memoId;
      lastEmittedRef.current = contentHtml;
      editor.commands.setContent(contentHtml || '<p></p>', false);
      return;
    }
    if (contentHtml !== lastEmittedRef.current && contentHtml !== editor.getHTML()) {
      lastEmittedRef.current = contentHtml;
      editor.commands.setContent(contentHtml || '<p></p>', false);
    }
  }, [editor, memoId, contentHtml]);

  const cycleFontSize = () => {
    const cur = normalizeFontSize(fontSize);
    const idx = ALLOWED_FONT_SIZES.indexOf(cur as (typeof ALLOWED_FONT_SIZES)[number]);
    const next = ALLOWED_FONT_SIZES[(idx + 1) % ALLOWED_FONT_SIZES.length];
    onChangeFontSize(next);
  };

  if (!editor) return null;

  return (
    <div className="memo-editor-wrap">
      <div
        className="memo-editor-scroll"
        style={{ fontSize: `${normalizeFontSize(fontSize)}px` }}
        onClick={() => {
          if (!editor.isFocused) editor.commands.focus();
        }}
      >
        <EditorContent editor={editor} />
      </div>

      <div className="editor-toolbar">
        <div className="editor-toolbar-group">
          <button
            type="button"
            className={`toolbar-btn ${editor.isActive('bold') ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleBold().run();
            }}
            title="굵게 (Ctrl+B)"
            aria-label="굵게"
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            className={`toolbar-btn ${editor.isActive('underline') ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleUnderline().run();
            }}
            title="밑줄 (Ctrl+U)"
            aria-label="밑줄"
          >
            <UnderlineIcon size={14} />
          </button>
          <button
            type="button"
            className={`toolbar-btn ${editor.isActive('strike') ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleStrike().run();
            }}
            title="취소선"
            aria-label="취소선"
          >
            <Strikethrough size={14} />
          </button>
          <button
            type="button"
            className={`toolbar-btn ${editor.isActive('taskList') ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleTaskList().run();
            }}
            title="체크리스트"
            aria-label="체크리스트"
          >
            <CheckSquare size={14} />
          </button>
          <button
            type="button"
            className={`toolbar-btn ${editor.isActive('bulletList') ? 'is-active' : ''}`}
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().toggleBulletList().run();
            }}
            title="글머리 기호"
            aria-label="글머리 기호"
          >
            <List size={14} />
          </button>
          <button
            type="button"
            className="toolbar-btn tabular"
            onMouseDown={(e) => {
              e.preventDefault();
              cycleFontSize();
            }}
            title="글자 크기 변경"
            aria-label="글자 크기 변경"
          >
            <Type size={13} />
            <span>{normalizeFontSize(fontSize)}</span>
          </button>
        </div>

        {footerRight ? <div className="editor-toolbar-group">{footerRight}</div> : null}
      </div>
    </div>
  );
}
