const MAX = 3 * 1024 * 1024;

function toBase64(buf: ArrayBuffer): string {
  let s = "";
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The chosen .glb as base64, or a message saying what is wrong with it. */
export async function readGlb(file: unknown): Promise<{ data: string } | { error: string }> {
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".glb"))
    return { error: "Choose a .glb file." };
  if (file.size > MAX) return { error: "The file is larger than 3 MB." };
  return { data: toBase64(await file.arrayBuffer()) };
}
