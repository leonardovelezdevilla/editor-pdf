/* ZIP sin compresión (las imágenes PNG ya van comprimidas): un solo archivo en vez de una descarga por página. */
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Uint8Array) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function crearZip(archivos: { nombre: string; bytes: Uint8Array }[]): Blob {
  const f = new Date(), hora = (f.getHours() << 11) | (f.getMinutes() << 5) | (f.getSeconds() >> 1), dia = ((f.getFullYear() - 1980) << 9) | ((f.getMonth() + 1) << 5) | f.getDate();
  const partes: BlobPart[] = [], indice: BlobPart[] = []; let pos = 0, tamIndice = 0;
  for (const a of archivos) {
    const nombre = new TextEncoder().encode(a.nombre);
    const comun = new DataView(new ArrayBuffer(26)); // versión, marca UTF-8, método, fecha, crc, tamaños, largo del nombre
    comun.setUint16(0, 20, true); comun.setUint16(2, 0x0800, true); comun.setUint16(6, hora, true); comun.setUint16(8, dia, true);
    comun.setUint32(10, crc32(a.bytes), true); comun.setUint32(14, a.bytes.length, true); comun.setUint32(18, a.bytes.length, true); comun.setUint16(22, nombre.length, true);
    partes.push(new Uint8Array([0x50, 0x4b, 3, 4]), comun.buffer as ArrayBuffer, nombre, a.bytes as BlobPart);
    const fin = new DataView(new ArrayBuffer(14)); fin.setUint32(10, pos, true); // comentario, disco, atributos y posición
    indice.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), comun.buffer as ArrayBuffer, fin.buffer as ArrayBuffer, nombre);
    pos += 30 + nombre.length + a.bytes.length; tamIndice += 46 + nombre.length;
  }
  const cola = new DataView(new ArrayBuffer(22)); cola.setUint32(0, 0x06054b50, true);
  cola.setUint16(8, archivos.length, true); cola.setUint16(10, archivos.length, true); cola.setUint32(12, tamIndice, true); cola.setUint32(16, pos, true);
  return new Blob([...partes, ...indice, cola.buffer as ArrayBuffer], { type: 'application/zip' });
}
