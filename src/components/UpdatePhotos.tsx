import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { useToast } from "./ui";
import { shrink } from "../lib/actions";
import {
  removeUpdatePhotos,
  uploadUpdatePhoto,
  UPDATE_PHOTOS_MAX,
} from "../lib/cal";
import { useSigned } from "../lib/proto";

// Photos on a daily update. Same as comment photos: shrunk to 1600px, kept in the private
// prototypes bucket, opened full size in a new tab. The update's text is still what counts;
// photos go with it.

/** The photos being edited for one group's update. `saved` is what the stored update has now. */
export function useUpdatePhotos(groupId: string | undefined, saved: string[]) {
  const toast = useToast();
  const [photos, setPhotos] = useState<string[]>(saved);
  const [uploading, setUploading] = useState(0);
  const key = saved.join("|");
  useEffect(() => setPhotos(saved), [key, groupId]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (files: FileList | null) => {
    if (!files?.length || !groupId) return;
    const room = UPDATE_PHOTOS_MAX - photos.length - uploading;
    const list = [...files];
    if (room <= 0)
      return toast(`An update takes ${UPDATE_PHOTOS_MAX} photos at most`);
    if (list.length > room)
      toast(
        `Only the first ${room} fit, an update takes ${UPDATE_PHOTOS_MAX} at most`,
      );
    for (const f of list.slice(0, room)) {
      setUploading((n) => n + 1);
      try {
        const res = await uploadUpdatePhoto(groupId, await shrink(f, 1600));
        if (res.error) toast(res.error);
        else setPhotos((ps) => [...ps, res.path!]);
      } catch {
        toast("That photo couldn't be read");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  /** Off the update. A photo that was never sent goes from storage now; a sent one when the change is saved. */
  const remove = (p: string) => {
    setPhotos((ps) => ps.filter((x) => x !== p));
    if (!saved.includes(p)) removeUpdatePhotos([p]);
  };

  /** Drops photos added but not sent, for Cancel. */
  const reset = () => {
    const fresh = photos.filter((p) => !saved.includes(p));
    if (fresh.length) removeUpdatePhotos(fresh);
    setPhotos(saved);
  };

  return { photos, uploading, add, remove, reset };
}

/** The camera button. Sits next to the Send button. */
export function AddPhotoButton({
  add,
  label = "Add photos",
}: {
  add: (files: FileList | null) => Promise<unknown>;
  label?: string;
}) {
  return (
    <label className="q-btn cal-photo-add">
      <Icon name="camera" size={18} />
      {label}
      <input
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => add(e.target.files).then(() => (e.target.value = ""))}
      />
    </label>
  );
}

/** Thumbnails while writing, each with a remove button, and grey boxes for ones still uploading. */
export function EditPhotos({
  photos,
  uploading,
  remove,
}: {
  photos: string[];
  uploading: number;
  remove: (p: string) => void;
}) {
  const url = useSigned(photos);
  if (!photos.length && !uploading) return null;
  return (
    <div className="cal-note__photos">
      {photos.map((p) => (
        <span key={p} className="cal-note__photo">
          {url(p) && <img src={url(p)!} alt="" />}
          <button
            type="button"
            className="cal-note__unphoto"
            aria-label="Remove photo"
            onClick={() => remove(p)}
          >
            <Icon name="close" size={14} />
          </button>
        </span>
      ))}
      {Array.from({ length: uploading }, (_, i) => (
        <span key={`u${i}`} className="cal-note__photo cal-note__photo--wait" />
      ))}
    </div>
  );
}

/** Thumbnails on a sent update. Each opens the full photo. */
export function UpdatePhotos({
  paths,
  group,
}: {
  paths: string[] | null | undefined;
  group: string;
}) {
  const list = paths ?? [];
  const url = useSigned(list);
  if (!list.length) return null;
  return (
    <div className="cal-note__photos">
      {list.map((p, i) => {
        const u = url(p);
        return u ? (
          <a
            key={p}
            href={u}
            target="_blank"
            rel="noreferrer"
            className="cal-note__photo"
          >
            <img
              src={u}
              alt={`${group} update, photo ${i + 1}`}
              loading="lazy"
            />
          </a>
        ) : (
          <span key={p} className="cal-note__photo cal-note__photo--wait" />
        );
      })}
    </div>
  );
}
