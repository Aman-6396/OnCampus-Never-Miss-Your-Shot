import { StateBlock } from './StateBlock.jsx';

export function EmptyState({ title, message, action }) {
  return <StateBlock kind="empty" title={title} message={message} action={action} />;
}
