import { ICONOS } from './iconos-datos';

export function Icono({ n, peque, className = '' }: { n: string; peque?: boolean; className?: string }) {
  return <svg className={`i ${peque ? 'i-sm' : ''} ${className}`} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONOS[n] ?? '' }} />;
}
