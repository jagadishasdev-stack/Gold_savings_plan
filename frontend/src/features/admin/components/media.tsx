import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, GripVertical, ImagePlus, Loader2, Star, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { request, staffApi } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { cn } from '@/utils/cn';

export async function uploadMedia(file: File, kind: 'image' | 'video', folder: 'products' | 'banners' | 'content' = 'products') {
  const form = new FormData();
  form.append('file', file);
  const res = await request<{ url: string }>(staffApi, { method: 'POST', url: `/admin/uploads/${kind}`, params: kind === 'image' ? { folder } : undefined, data: form, timeout: 120_000 });
  return res.url;
}

export interface EditableImage {
  /** Server id for images that already exist */
  id?: string;
  url: string;
  alt?: string;
  isPrimary?: boolean;
}

/**
 * Product gallery editor: upload several images, drag (or use the arrow
 * buttons) to reorder, choose the main image, remove. Changes are saved with the
 * product. Square images of at least 1200 px look best with zoom.
 */
export function ImageManager({ images, onChange, max = 12 }: { images: EditableImage[]; onChange: (v: EditableImage[]) => void; max?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const primary = Math.max(0, images.findIndex((i) => i.isPrimary));

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files].slice(0, max - images.length);
    setBusy(list.length);
    const uploaded: EditableImage[] = [];
    for (const f of list) {
      try {
        uploaded.push({ url: await uploadMedia(f, 'image') });
      } catch (e) {
        toast.error(`${f.name}: ${errorMessage(e)}`);
      }
      setBusy((b) => b - 1);
    }
    onChange([...images, ...uploaded].map((img, i, all) => ({ ...img, isPrimary: all.some((x) => x.isPrimary) ? img.isPrimary : i === 0 })));
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };

  return (
    <div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {images.map((img, i) => (
          <li
            key={img.id ?? img.url}
            draggable
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (drag !== null) move(drag, i);
              setDrag(null);
            }}
            className={cn('group relative aspect-square overflow-hidden rounded-lg border bg-surface-2', i === primary ? 'border-brand ring-2 ring-brand/30' : 'border-line', drag === i && 'opacity-50')}
          >
            <img src={img.url} alt={img.alt ?? ''} className="size-full object-cover" />
            <GripVertical className="absolute left-1 top-1 size-4 cursor-grab text-white drop-shadow" aria-hidden />
            {i === primary && <span className="absolute right-1 top-1 rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold text-on-brand">Main</span>}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-night/70 p-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <IconBtn label="Move left" onClick={() => move(i, i - 1)} disabled={i === 0}><ArrowLeft /></IconBtn>
              <IconBtn label="Set as main image" onClick={() => onChange(images.map((x, k) => ({ ...x, isPrimary: k === i })))} disabled={i === primary}><Star /></IconBtn>
              <IconBtn
                label="Remove image"
                onClick={() => {
                  const rest = images.filter((_, k) => k !== i);
                  const hasMain = rest.some((x) => x.isPrimary);
                  onChange(rest.map((x, k) => ({ ...x, isPrimary: hasMain ? !!x.isPrimary : k === 0 })));
                }}
              >
                <Trash2 />
              </IconBtn>
              <IconBtn label="Move right" onClick={() => move(i, i + 1)} disabled={i === images.length - 1}><ArrowRight /></IconBtn>
            </div>
          </li>
        ))}
        {images.length < max && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void add(e.dataTransfer.files);
              }}
              className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-xs font-semibold text-muted transition-colors hover:border-brand hover:text-ink"
            >
              {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
              {busy ? `Uploading ${busy}…` : 'Add images'}
            </button>
          </li>
        )}
      </ul>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <p className="mt-2 text-xs text-muted">JPG, PNG or WebP up to 5 MB each. Square images of 1200 × 1200 px or larger work best with zoom. Drag to reorder.</p>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="flex size-7 items-center justify-center rounded text-white hover:bg-white/15 disabled:opacity-30 [&_svg]:size-3.5">
      {children}
    </button>
  );
}

/** Single image field (banners, categories): upload or paste a URL. */
export function SingleImageField({ value, onChange, folder, label = 'Upload image' }: { value: string; onChange: (url: string) => void; folder: 'banners' | 'products' | 'content'; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <div className="size-16 shrink-0 overflow-hidden rounded-md border border-line bg-surface-2">{value && <img src={value} alt="" className="size-full object-cover" />}</div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        loading={busy}
        onClick={() => input.current?.click()}
      >
        <Upload /> {value ? 'Replace' : label}
      </Button>
      {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}>Remove</Button>}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            onChange(await uploadMedia(f, 'image', folder));
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
