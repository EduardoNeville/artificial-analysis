// Media model families as published by /api/nav. The four family arrays are the
// only per-family records the site serves publicly: the modality pages hold
// model-level data and opaque encrypted timeseries, not family records.
import { nav, ToolError } from '../lib/aa.mjs';

const MODALITIES = [
  ['image_generation', 'imageModelFamilies'],
  ['video_generation', 'videoModelFamilies'],
  ['speech_to_text', 'sttModelFamilies'],
  ['text_to_speech', 'textToSpeechModelFamilies'],
];

// stt families publish logo but no creator/id; keep whichever fields exist.
const family = (row) => {
  const out = { slug: row.slug, name: row.name };
  if (row.id) out.id = row.id;
  if (row.creator) out.creator = row.creator;
  if (row.logo) out.logo = row.logo;
  return out;
};

export default {
  id: 'artificial-analysis--~get_speech_image_video_models',
  name: 'List speech, image and video models',
  description:
    'List Speech, Image, and Video model families: separate arrays for image generation, video generation, speech-to-text and text-to-speech families, each with its published slug, name, creator and logo, plus per-array counts.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: { type: 'object', additionalProperties: true, properties: {} },
  async run() {
    const data = await nav();
    const out = { counts: {} };
    for (const [key, navKey] of MODALITIES) {
      const rows = data?.[navKey];
      if (!Array.isArray(rows)) throw new ToolError('upstream_invalid', `nav payload has no ${navKey} array`);
      out[key] = rows.map(family);
      out.counts[key] = out[key].length;
    }
    return out;
  },
};
