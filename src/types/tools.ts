export type ToolId =
  | 'home'
  | 'pdf-signer'
  | 'image-compressor'
  | 'url-shortener'
  | 'link-validator'
  | 'pdf-tools'
  | 'form-resizer'
  | 'whatsapp-direct'
  | 'temp-note'
  | 'password-generator';

export interface ToolMeta {
  id: Exclude<ToolId, 'home'>;
  name: string;
  shortName: string;
  description: string;
  category: 'Documents' | 'Images' | 'Links & Messaging' | 'Security & Notes';
  mode: 'Browser-only' | 'Cloud sync';
}

export const TOOLS: ToolMeta[] = [
  {
    id: 'pdf-signer',
    name: 'PDF Signer',
    shortName: 'Sign PDF',
    description: 'Draw or type a signature, position it on any page, and export cleanly.',
    category: 'Documents',
    mode: 'Browser-only',
  },
  {
    id: 'pdf-tools',
    name: 'Image to PDF & Merger',
    shortName: 'PDF Tools',
    description: 'Convert ordered images into a single PDF or merge multiple PDF files.',
    category: 'Documents',
    mode: 'Browser-only',
  },
  {
    id: 'image-compressor',
    name: 'Image Compressor',
    shortName: 'Compress',
    description: 'Shrink JPG, PNG, or WebP files by quality or exact target KB size.',
    category: 'Images',
    mode: 'Browser-only',
  },
  {
    id: 'form-resizer',
    name: 'Form Photo & Sign Resizer',
    shortName: 'Form Resizer',
    description: 'Crop and compress passport photos and signature boxes under strict KB caps.',
    category: 'Images',
    mode: 'Browser-only',
  },
  {
    id: 'url-shortener',
    name: 'URL Shortener',
    shortName: 'Short URL',
    description: 'Create custom short links with click tracking stored in Firestore.',
    category: 'Links & Messaging',
    mode: 'Cloud sync',
  },
  {
    id: 'link-validator',
    name: 'Link Validator',
    shortName: 'Check Links',
    description: 'Audit one or many URLs for syntax, HTTPS safety, phishing patterns, and reachability.',
    category: 'Links & Messaging',
    mode: 'Browser-only',
  },
  {
    id: 'whatsapp-direct',
    name: 'WhatsApp Direct Message',
    shortName: 'WhatsApp',
    description: 'Start a WhatsApp chat with any number and message without saving contacts.',
    category: 'Links & Messaging',
    mode: 'Browser-only',
  },
  {
    id: 'temp-note',
    name: 'Temp Note & Text Share',
    shortName: 'Temp Notes',
    description: 'Share notes or snippets across devices using a short disposable code.',
    category: 'Security & Notes',
    mode: 'Cloud sync',
  },
  {
    id: 'password-generator',
    name: 'Password & PIN Generator',
    shortName: 'Passwords',
    description: 'Generate cryptographically random passwords or PINs with entropy check.',
    category: 'Security & Notes',
    mode: 'Browser-only',
  },
];
