import {
  FileSignature,
  Files,
  ImageDown,
  Crop,
  Link2,
  ShieldCheck,
  MessageCircle,
  StickyNote,
  KeyRound,
  LayoutGrid,
} from 'lucide-react';
import type { ToolId } from '../types/tools';

interface ToolIconProps {
  id: ToolId;
  className?: string;
}

export function ToolIcon({ id, className = 'w-4 h-4' }: ToolIconProps) {
  switch (id) {
    case 'home':
      return <LayoutGrid className={className} />;
    case 'pdf-signer':
      return <FileSignature className={className} />;
    case 'pdf-tools':
      return <Files className={className} />;
    case 'image-compressor':
      return <ImageDown className={className} />;
    case 'form-resizer':
      return <Crop className={className} />;
    case 'url-shortener':
      return <Link2 className={className} />;
    case 'link-validator':
      return <ShieldCheck className={className} />;
    case 'whatsapp-direct':
      return <MessageCircle className={className} />;
    case 'temp-note':
      return <StickyNote className={className} />;
    case 'password-generator':
      return <KeyRound className={className} />;
  }
}
