import { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { TOOLS, type ToolId, type ToolMeta } from '../types/tools';
import { cn } from '../lib/utils';
import { ToolIcon } from './ToolIcon';

interface DashboardHomeProps {
  onSelectTool: (id: ToolId) => void;
}

const CATEGORIES: Array<'All' | ToolMeta['category']> = [
  'All',
  'Documents',
  'Images',
  'Links & Messaging',
  'Security & Notes',
];

export function DashboardHome({ onSelectTool }: DashboardHomeProps) {
  const [category, setCategory] = useState<'All' | ToolMeta['category']>('All');
  const [query, setQuery] = useState('');

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      const matchesCat = category === 'All' || tool.category === category;
      const matchesQuery =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [category, query]);

  return (
    <div className="space-y-6">
      {/* Intro & Search Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Everyday File, Image &amp; Link Utilities
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              PDFs and images are processed directly inside your browser with zero file uploads. Short links and temporary notes sync through Firestore.
            </p>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter utilities..."
              aria-label="Filter utilities"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>
        </div>

        {/* Interactive Category Filter */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                'min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                category === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Tools Grid */}
      {filteredTools.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">No utilities match "{query}".</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('All');
            }}
            className="min-h-[40px] px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTools.map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              className="group flex flex-col justify-between text-left bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-10 h-10 rounded-lg bg-slate-100 group-hover:bg-blue-50 text-slate-700 group-hover:text-blue-600 flex items-center justify-center transition-colors shrink-0">
                    <ToolIcon id={tool.id} className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {tool.category} · {tool.mode}
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                    {tool.name}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    {tool.description}
                  </p>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-blue-600">
                <span>Open Tool</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
