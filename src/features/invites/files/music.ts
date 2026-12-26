import { musicUrl, type MusicId } from "@/domain/invites/music";
import { VIDEO_LEAD } from "./encoder";

/**
 * The music for the video, ready to be put beside the pictures: the packets of the file the page plays, copied as they
 * are. Nothing is decoded or encoded again, so every browser that makes the video can add it, with no loss.
 */
export type MusicPackets = Readonly<{
  rate: number;
  channels: number;
  packets: readonly Uint8Array[];
}>;

/** Samples in a packet of AAC. */
const PACKET = 1024;
/** What the encoder puts before the first real sample. */
const PRIMING = 2112;
/** One packet of silence, two channels (AAC-LC): the closed invitation at the start of the video. */
const SILENCE = Uint8Array.of(0x21, 0x00, 0x49, 0x90, 0x02, 0x19, 0x00, 0x23, 0x80);

/**
 * Reads one of OUR files (`public/musica`, made once and tested one by one): one track, its packets one after the other.
 * Not a reader for any MP4: what is not as expected is an error.
 */
export function readMusic(file: ArrayBuffer): MusicPackets {
  const view = new DataView(file);
  const name = (at: number) => String.fromCharCode(...new Uint8Array(file, at + 4, 4));
  /** The box `path` leads to: where its content starts. */
  const box = (path: readonly string[]): number => {
    let at = 0;
    let end = file.byteLength;
    for (const wanted of path) {
      while (at < end && name(at) !== wanted) at += Math.max(8, view.getUint32(at));
      if (at >= end) throw new Error(`Music: no ${wanted}`);
      end = at + view.getUint32(at);
      at += 8;
    }
    return at;
  };
  const track = ["moov", "trak", "mdia"];
  const rate = view.getUint32(box([...track, "mdhd"]) + 12);
  const table = [...track, "minf", "stbl"];
  // the sample entry: 8 bytes of table, 8 of box, then the number of channels 16 bytes on
  const channels = view.getUint16(box([...table, "stsd"]) + 8 + 8 + 16);
  const sizes = box([...table, "stsz"]);
  let at = view.getUint32(box([...table, "stco"]) + 8);
  const packets: Uint8Array[] = [];
  for (let i = 0; i < view.getUint32(sizes + 8); i++) {
    const size = view.getUint32(sizes + 12 + i * 4);
    packets.push(new Uint8Array(file, at, size));
    at += size;
  }
  if (rate !== 44_100 || channels !== 2 || packets.length === 0) throw new Error("Music: not ours");
  return { rate, channels, packets };
}

/** What `makeVideo` takes: the packets with their moment, silence included, in microseconds. */
export type VideoMusic = Readonly<{
  packets: readonly Readonly<{ data: Uint8Array; at: number }>[];
  /** How long a packet lasts. */
  each: number;
  config: Readonly<{
    codec: string;
    sampleRate: number;
    numberOfChannels: number;
    description: Uint8Array;
  }>;
}>;

/** The music with silence before it, for as long as the video shows the closed invitation. */
export function forVideo({ rate, channels, packets }: MusicPackets, lead: number): VideoMusic {
  const before = Math.max(0, Math.round((lead * rate - PRIMING) / PACKET));
  const micro = (packet: number) => Math.round((packet * PACKET * 1e6) / rate);
  return {
    packets: [...Array.from({ length: before }, () => SILENCE), ...packets].map((data, i) => ({
      data,
      at: micro(i),
    })),
    each: micro(1),
    // AAC-LC, 44.1 kHz, two channels: what a player needs to know before the first packet
    config: {
      codec: "mp4a.40.2",
      sampleRate: rate,
      numberOfChannels: channels,
      description: Uint8Array.of(0x12, 0x10),
    },
  };
}

export async function loadMusic(id: MusicId, signal: AbortSignal): Promise<VideoMusic> {
  const read = async () => {
    const answer = await fetch(musicUrl(id), { signal });
    if (!answer.ok) throw new Error(`Music: ${answer.status}`);
    return forVideo(readMusic(await answer.arrayBuffer()), VIDEO_LEAD);
  };
  // a line that drops for a moment is not a reason to start the whole video again
  return read()
    .catch(() => {
      signal.throwIfAborted();
      return read();
    })
    .catch((error: unknown) => {
      signal.throwIfAborted();
      // a name of its own: it says nothing about the phone, so a smaller video would not help
      throw Object.assign(new Error("Music: not loaded", { cause: error }), { name: "MusicError" });
    });
}
