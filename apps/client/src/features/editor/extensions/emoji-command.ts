import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { SuggestionOptions } from "@tiptap/suggestion";
import getEmojiItems from "../components/emoji-menu/emoji-items";
import renderEmojiItems from "../components/emoji-menu/render-emoji-items";
export const emojiMenuPluginKey = new PluginKey("emoji-command");

const Command = Extension.create({
  name: "emoji-command",

  addOptions() {
    return {
      suggestion: {
        char: ":",
        command: ({ editor, range, props }) => {
          props.command({ editor, range, props });
        },
        allow: ({ editor, state, range, isActive }) => {
          const $from = state.doc.resolve(range.from);

          // Disable emoji menu inside code blocks
          if ($from.parent.type.name === "codeBlock") {
            return false;
          }

          // If menu is showing keep it open
          if (isActive) {
            return true;
          }

          // Check if the user inserted text
          // Avoid to open the menu when the cursor is just after the colon
          if (state.doc.content.size === editor.state.doc.content.size) {
            return false;
          }

          // Open the menu only if the user typed colon + one char
          if (range.to - range.from !== 2) {
            return false;
          }

          return true;
        },
      } as Partial<SuggestionOptions>,
    };
  },

  addProseMirrorPlugins() {
    return [
      Suggestion({
        pluginKey: emojiMenuPluginKey,
        ...this.options.suggestion,
        editor: this.editor,
      }),
    ];
  },
});

const EmojiCommand = Command.configure({
  suggestion: {
    items: getEmojiItems,
    render: renderEmojiItems,
  },
});

export default EmojiCommand;
