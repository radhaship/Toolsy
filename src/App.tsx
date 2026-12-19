import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ChevronRight, LayoutGrid, Menu, X } from 'lucide-react';
import { TOOLS, type ToolId, type ToolMeta } from './types/tools';
import { cn } from './lib/utils';
import { ToolIcon } from './components/ToolIcon';
import { DashboardHome } from './components/DashboardHome';
import { ShortLinkRedirect } from './components/ShortLinkRedirect';
import { PdfSignerTool } from './components/tools/PdfSignerTool';
import { ImageCompressorTool } from './components/tools/ImageCompressorTool';
import { UrlShortenerTool } from './components/tools/UrlShortenerTool';
import { LinkValidatorTool } from './components/tools/LinkValidatorTool';
import { PdfToolsTool } from './components/tools/PdfToolsTool';
import { FormResizerTool } from './components/tools/FormResizerTool';
import { WhatsAppTool } from './components/tools/WhatsAppTool';
import { TempNoteTool } from './components/tools/TempNoteTool';
import { PasswordGeneratorTool } from './components/tools/PasswordGeneratorTool';

const CATEGORY_ORDER: ToolMeta['category'][] = [
  'Documents',
  'Images',
  'Links & Messaging',
  'Security & Notes',
];

function getInitialRouteState(): {
  redirectCode: string | null;
  initialTool: ToolId;
  initialNoteCode?: string;
} {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  const sParam = params.get('s');
  if (sParam) {
    return { redirectCode: sParam.trim(), initialTool: 'home' };
  }

  const shortMatch = path.match(/^\/s\/([a-zA-Z0-9_-]+)\/?$/);
  if (shortMatch && shortMatch[1]) {
    return { redirectCode: shortMatch[1], initialTool: 'home' };
  }

  const noteParam = params.get('note');
  if (noteParam) {
    return {
      redirectCode: null,
      initialTool: 'temp-note',
      initialNoteCode: noteParam.trim().toUpperCase(),
    };
  }

  const toolParam = params.get('tool') as ToolId | null;
  if (toolParam && (toolParam === 'home' || TOOLS.some((t) => t.id === toolParam))) {
    return { redirectCode: null, initialTool: toolParam };
  }

  return { redirectCode: null, initialTool: 'home' };
}

export default function App() {
  const initialRoute = useMemo(() => getInitialRouteState(), []);
  const [redirectCode, setRedirectCode] = useState<string | null>(initialRoute.redirectCode);
  const [activeTool, setActiveTool] = useState<ToolId>(initialRoute.initialTool);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentMeta = useMemo(
    () => TOOLS.find((t) => t.id === activeTool) || null,
    [activeTool]
  );

  const selectTool = (id: ToolId) => {
    setActiveTool(id);
    setMobileMenuOpen(false);
    const url = new URL(window.location.href);
    url.pathname = '/';
    url.searchParams.delete('s');
    if (id === 'home') {
      url.searchParams.delete('tool');
    } else {
      url.searchParams.set('tool', id);
    }
    if (id !== 'temp-note') {
      url.searchParams.delete('note');
    }
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  if (redirectCode) {
    return (
      <ShortLinkRedirect
        shortCode={redirectCode}
        onBackToApp={() => {
          setRedirectCode(null);
          selectTool('home');
        }}
      />
    );
  }

  const renderToolView = () => {
    switch (activeTool) {
      case 'home':
        return <DashboardHome onSelectTool={selectTool} />;
      case 'pdf-signer':
        return <PdfSignerTool />;
      case 'image-compressor':
        return <ImageCompressorTool />;
      case 'url-shortener':
        return <UrlShortenerTool />;
      case 'link-validator':
        return <LinkValidatorTool />;
      case 'pdf-tools':
        return <PdfToolsTool />;
      case 'form-resizer':
        return <FormResizerTool />;
      case 'whatsapp-direct':
        return <WhatsAppTool />;
      case 'temp-note':
        return <TempNoteTool initialCode={initialRoute.initialNoteCode} />;
      case 'password-generator':
        return <PasswordGeneratorTool />;
    }
  };

  const renderNavItems = () => (
    <div className="space-y-5">
      <div>
        <button
          type="button"
          onClick={() => selectTool('home')}
          className={cn(
            'w-full flex items-center gap-2.5 min-h-[42px] px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer',
            activeTool === 'home'
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          )}
        >
          <LayoutGrid className="w-4 h-4 shrink-0" />
          <span className="truncate">All Utilities</span>
        </button>
      </div>

      {CATEGORY_ORDER.map((cat) => {
        const items = TOOLS.filter((t) => t.category === cat);
        return (
          <div key={cat} className="space-y-1">
            <p className="px-3 text-xs font-semibold text-slate-400">{cat}</p>
            <div className="space-y-0.5">
              {items.map((tool) => {
                const isActive = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => selectTool(tool.id)}
                    className={cn(
                      'w-full flex items-center gap-2.5 min-h-[42px] px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer text-left',
                      isActive
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    )}
                  >
                    <ToolIcon
                      id={tool.id}
                      className={cn('w-4 h-4 shrink-0', isActive ? 'text-blue-600' : 'text-slate-500')}
                    />
                    <span className="truncate">{tool.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
          <div className="h-14 px-5 flex items-center border-b border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => selectTool('home')}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
            >
              Toolsy
            </button>
          </div>
          <nav aria-label="Utility navigation" className="flex-1 overflow-y-auto p-3">
            {renderNavItems()}
          </nav>
        </aside>

        {/* Mobile Compact Top Header (48px) */}
        <header className="lg:hidden sticky top-0 z-30 h-12 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => selectTool('home')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Toolsy
          </button>

          <span className="text-xs font-medium text-slate-600 truncate">
            {currentMeta ? currentMeta.shortName : 'Dashboard'}
          </span>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open tool menu"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        </header>

        {/* Mobile Slide-Over Tool Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="lg:hidden fixed inset-0 z-50 flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setMobileMenuOpen(false)}
                className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              />
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="relative w-72 max-w-[85vw] bg-white h-full shadow-xl flex flex-col z-10"
              >
                <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
                  <span className="text-base font-bold text-slate-900">All Utilities</span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="flex-1 overflow-y-auto p-3">{renderNavItems()}</nav>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Main Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Desktop Top Bar */}
          <header className="hidden lg:flex h-14 px-8 bg-white border-b border-slate-200 items-center justify-between gap-8 shrink-0">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => selectTool('home')}
                className="text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
              >
                Dashboard
              </button>
              {currentMeta && (
                <>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="font-semibold text-slate-900 truncate">{currentMeta.name}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-4 shrink-0">
              {currentMeta ? (
                <button
                  type="button"
                  onClick={() => selectTool('home')}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All Utilities
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => selectTool('pdf-signer')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open PDF Signer
                </button>
              )}
            </div>
          </header>

          {/* Main Content Area */}
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 lg:pb-10">
            {currentMeta && (
              <div className="mb-5 sm:mb-6 pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                    {currentMeta.name}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">{currentMeta.description}</p>
                </div>
                <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                  {currentMeta.category} · {currentMeta.mode}
                </span>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTool}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {renderToolView()}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Fixed Bottom Tab Bar (56px, combined sticky <= 15% viewport height) */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        >
          <div className="grid grid-cols-5 h-14 items-center">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'pdf-signer', label: 'Sign PDF' },
                { id: 'image-compressor', label: 'Compress' },
                { id: 'url-shortener', label: 'Short URL' },
              ] as const
            ).map((tab) => {
              const isActive = activeTool === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTool(tab.id)}
                  className={cn(
                    'flex flex-col items-center justify-center h-full px-1 transition-colors cursor-pointer',
                    isActive ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
                  )}
                >
                  <ToolIcon id={tab.id} className="w-5 h-5" />
                  <span className="text-[10px] font-medium tracking-tight mt-0.5 truncate max-w-full">
                    {tab.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex flex-col items-center justify-center h-full px-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight mt-0.5">All Tools</span>
            </button>
          </div>
        </nav>
      </div>
    </MotionConfig>
  );
}
