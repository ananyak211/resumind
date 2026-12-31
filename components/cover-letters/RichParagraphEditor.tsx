"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

/**
 * M6-5's "rich-text editor": bold and italic only - every other StarterKit node (headings,
 * lists, blockquote, code block, horizontal rule) is disabled so the stored HTML is always
 * exactly one `<p>` of inline text (see lib/cover-letters/html.ts and services/doc/app/
 * richtext.py, which only ever parse <strong>/<em> inline formatting).
 */
export function RichParagraphEditor({
  html,
  onChange,
  disabled,
}: {
  html: string;
  onChange: (html: string) => void;
  disabled?: boolean;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
        paragraph: { HTMLAttributes: {} },
      }),
    ],
    content: `<p>${html}</p>`,
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      const innerHtml = editor.getHTML().replace(/^<p>/, "").replace(/<\/p>$/, "");
      onChange(innerHtml);
    },
  });

  useEffect(() => {
    if (editor && editor.getHTML() !== `<p>${html}</p>`) editor.commands.setContent(`<p>${html}</p>`, { emitUpdate: false });
    // Only resync when the paragraph is swapped out from under the editor (e.g. after
    // Regenerate) - not on every keystroke, which would fight the user's own typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  if (!editor) return null;

  return (
    <div className="flex flex-col gap-1 rounded-md border border-input">
      <div className="flex gap-1 border-b border-border p-1">
        <Button
          type="button"
          variant={editor.isActive("bold") ? "default" : "ghost"}
          size="icon-sm"
          aria-label="Bold"
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant={editor.isActive("italic") ? "default" : "ghost"}
          size="icon-sm"
          aria-label="Italic"
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="size-3.5" />
        </Button>
      </div>
      <EditorContent editor={editor} className="prose prose-sm max-w-none px-2.5 py-1.5 text-sm [&_.ProseMirror]:outline-none" />
    </div>
  );
}
