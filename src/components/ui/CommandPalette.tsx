import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  FolderOpen,
  FileText,
  Table2,
  FileCode2,
  Sun,
  Moon,
} from 'lucide-react';
import { ALL_TOOLS, type ToolDefinition } from '../../data/toolsCatalog';
import { Modal } from './Modal';
import { ToolIcon } from '../tools/ToolIcon';

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenTool: (tool: ToolDefinition) => void;
  onOpenFile: () => void;
  onNewDoc: (kind: 'docx' | 'spreadsheet' | 'markdown' | 'text') => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onOpenTool,
  onOpenFile,
  onNewDoc,
  darkMode,
  onToggleDark,
}) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: 'open', label: 'Open any file…', hint: 'Ctrl+O', icon: <FolderOpen className="h-4 w-4" />, action: onOpenFile },
      { id: 'new-docx', label: 'New Word Document (.docx)', hint: 'Rich text', icon: <FileText className="h-4 w-4" />, action: () => onNewDoc('docx') },
      { id: 'new-xlsx', label: 'New Spreadsheet (.xlsx)', hint: 'Formulas', icon: <Table2 className="h-4 w-4" />, action: () => onNewDoc('spreadsheet') },
      { id: 'new-md', label: 'New Markdown Note (.md)', hint: 'Split preview', icon: <FileCode2 className="h-4 w-4" />, action: () => onNewDoc('markdown') },
      { id: 'theme', label: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode', hint: 'Appearance', icon: darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />, action: onToggleDark },
    ];
    const toolItems: CommandItem[] = ALL_TOOLS.map((t) => ({
      id: `tool-${t.id}`,
      label: t.title,
      hint: t.category,
      icon: <ToolIcon name={t.iconName} className="h-4 w-4" />,
      action: () => onOpenTool(t),
    }));
    return [...base, ...toolItems];
  }, [onOpenFile, onNewDoc, darkMode, onToggleDark, onOpenTool]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 24);
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q),
    ).slice(0, 30);
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => { setSelected(0); }, [query]);

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-lg">
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <Search className="h-4 w-4 text-ink-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => Math.min(filtered.length - 1, s + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => Math.max(0, s - 1)); }
            else if (e.key === 'Enter' && filtered[selected]) { e.preventDefault(); filtered[selected].action(); onClose(); }
          }}
          placeholder={`Search ${ALL_TOOLS.length} tools or actions…`}
          className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
        />
        <kbd className="rounded border border-line bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">ESC</kbd>
      </div>
      <div className="max-h-80 overflow-y-auto p-1.5">
        {filtered.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-ink-muted">No matching tools found.</p>
        ) : (
          filtered.map((item, idx) => (
            <button
              key={item.id}
              onClick={() => { item.action(); onClose(); }}
              onMouseEnter={() => setSelected(idx)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${idx === selected ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-subtle'}`}
            >
              <span className={idx === selected ? 'text-accent' : 'text-ink-muted'}>{item.icon}</span>
              <span className="flex-1 truncate font-medium">{item.label}</span>
              <span className="text-[11px] text-ink-muted">{item.hint}</span>
            </button>
          ))
        )}
      </div>
    </Modal>
  );
};
