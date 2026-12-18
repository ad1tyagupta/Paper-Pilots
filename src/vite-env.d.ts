/// <reference types="vite/client" />
declare module 'virtual:audio-manifest' {
  const files: string[];
  export default files;
}

interface Window { paperFiles?: Record<string, string> }
