import { StateBlock } from './StateBlock.jsx';

/** Thin, named wrapper over StateBlock so the file structure matches the
 * requested component list without a second implementation of loading UI. */
export function LoadingState({ rows = 3 }) {
  return <StateBlock kind="loading" rows={rows} />;
}
