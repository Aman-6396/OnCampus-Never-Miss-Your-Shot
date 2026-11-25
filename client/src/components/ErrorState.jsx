import { StateBlock } from './StateBlock.jsx';

export function ErrorState({ title = 'Something went wrong', message, onRetry }) {
  return (
    <StateBlock
      kind="error"
      title={title}
      message={message}
      action={onRetry && (
        <button type="button" className="oc-btn oc-btn--secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    />
  );
}
