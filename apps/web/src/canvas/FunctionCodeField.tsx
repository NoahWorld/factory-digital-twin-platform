import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { json, jsonLanguage } from "@codemirror/lang-json";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { highlightTree, tags } from "@lezer/highlight";
import "./function-code-field.css";

const colors = HighlightStyle.define([
  { tag: tags.keyword, class: "fn-keyword" },
  { tag: [tags.variableName, tags.name], class: "fn-variable" },
  { tag: tags.propertyName, class: "fn-property" },
  { tag: tags.function(tags.variableName), class: "fn-call" },
  { tag: tags.string, class: "fn-string" },
  { tag: [tags.number, tags.bool, tags.null], class: "fn-literal" },
  { tag: tags.operator, class: "fn-operator" },
  { tag: tags.comment, class: "fn-comment" },
]);

// Reuse the editor palette for the read-only result. Source text stays plain React text.
export function JsonOutput({ value }: { value: string }) {
  return useMemo(() => {
    if (!/^\s*[[{]/.test(value)) return value;
    const parts: ReactNode[] = [];
    let end = 0;
    highlightTree(jsonLanguage.parser.parse(value), colors, (from, to, classes) => {
      if (end < from) parts.push(value.slice(end, from));
      parts.push(<span key={from} className={classes}>{value.slice(from, to)}</span>);
      end = to;
    });
    parts.push(value.slice(end));
    return parts;
  }, [value]);
}

// Suggest only the component fields exposed by our interpreter, never browser globals.
function suggest(context: CompletionContext, paths: string[]) {
  const match = context.matchBefore(/\b(?:component|event)(?:\.[\w$]+)*\.[\w$]*/);
  if (!match) return null;
  const prefix = match.text.slice(0, match.text.lastIndexOf(".") + 1);
  const fields = prefix === "event." ? ["type", "source", "sourceId", "collectedAt", "sourceTimestamp", "timestamp"] :
    ["id", "type", ...paths].map(path => "component." + path).filter(path => path.startsWith(prefix))
      .map(path => path.slice(prefix.length).split(".")[0]);
  if (!fields.length) return null;
  return { from: match.from + prefix.length, options: [...new Set(fields)].map(label => ({ label, type: "property" })), validFor: /^[\w$]*$/ };
}

export type CodeHandle = {
  focus: () => void;
  insert: (text: string) => void;
  focusLine: (line: number) => void;
};

type FieldProps = {
  ref?: Ref<CodeHandle>;
  language: "script" | "json";
  label: string;
  value: string;
  limit: number;
  readOnly: boolean;
  fontSize: number;
  paths?: string[];
  onChange: (value: string) => void;
  onLimit: () => void;
};

export function FunctionCodeField(props: FieldProps) {
  const { ref, language, label, value, limit, readOnly, fontSize } = props;
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const latest = useRef(props);
  const [position, setPosition] = useState({ line: 1, column: 1 });
  const script = language === "script";
  useLayoutEffect(() => { latest.current = props; });

  useImperativeHandle(ref, () => ({
    focus() { editor.current?.focus(); },
    insert(text) {
      const view = editor.current;
      if (!view || view.state.readOnly) return;
      const { state } = view;
      const { from, to } = state.selection.main;
      // Accept a partially typed path without duplicating "component.props.".
      const before = state.sliceDoc(state.doc.lineAt(from).from, from);
      const prefix = /(?:^|[^\w$.])(component(?:\.[\w$]*|\[\d*\]?)*)$/.exec(before)?.[1];
      const start = prefix && text.startsWith(prefix) ? from - prefix.length : from;
      view.focus();
      view.dispatch({ changes: { from: start, to, insert: text }, selection: { anchor: start + text.length },
        scrollIntoView: true, userEvent: "input" });
    },
    focusLine(number) {
      const view = editor.current;
      if (!view || number < 1 || number > view.state.doc.lines) return;
      const { from, to } = view.state.doc.line(number);
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
      view.focus();
    },
  }), []);

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      doc: latest.current.value,
      extensions: [
        EditorView.contentAttributes.of({ "aria-label": label, "aria-readonly": String(readOnly),
          spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
        EditorView.editable.of(!readOnly), EditorState.readOnly.of(readOnly),
        script ? javascript() : json(), syntaxHighlighting(colors),
        lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), bracketMatching(),
        EditorView.lineWrapping, EditorState.tabSize.of(2), indentUnit.of("  "), indentOnInput(),
        history(), closeBrackets(), keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        script && !readOnly ? [
          placeholder("// 编写函数体，或点击「填入示例」"),
          autocompletion({ override: [context => suggest(context, latest.current.paths ?? [])], icons: false }),
        ] : [],
        EditorState.changeFilter.of(tr => {
          if (!tr.isUserEvent("input") && tr.annotation(Transaction.addToHistory) === false) return true;
          if (tr.changes.newLength <= limit || tr.changes.newLength <= tr.startState.doc.length) return true;
          latest.current.onLimit();
          return false;
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged && update.transactions.some(tr => tr.annotation(Transaction.addToHistory) !== false)) {
            latest.current.onChange(update.state.doc.toString());
          }
          if (script && (update.selectionSet || update.docChanged)) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            setPosition({ line: line.number, column: head - line.from + 1 });
          }
        }),
      ],
    });
    editor.current = view;
    return () => { view.destroy(); editor.current = null; };
  }, [script, label, limit, readOnly]);

  useLayoutEffect(() => {
    const view = editor.current!;
    if (value !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value }, selection: { anchor: 0 },
        annotations: Transaction.addToHistory.of(false), scrollIntoView: true });
    }
  }, [value]);

  useLayoutEffect(() => { editor.current?.requestMeasure(); }, [fontSize]);

  return <div className={script ? "function-code" : "function-json"}>
    {script && <code className="function-signature"><span className="fn-keyword">function</span>{" "}
      <span className="fn-call">update</span>(<span className="fn-variable">component</span>,{" "}
      <span className="fn-variable">data</span>, <span className="fn-variable">event</span>) {"{"}</code>}
    <div className="function-cm" ref={host} />
    {script && <div className="function-status">
      <code>{"}"}</code><span>行 {position.line}，列 {position.column}</span><span>空格 2</span>
    </div>}
  </div>;
}
