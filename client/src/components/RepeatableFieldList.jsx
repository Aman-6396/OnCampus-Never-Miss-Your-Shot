import './RepeatableFieldList.css';

/**
 * One editor for every "add / edit / remove a row" list on the profile —
 * work experience, additional education, additional social links — so there
 * is a single implementation rather than three near-copies.
 *
 * fields: [{ key, label, placeholder?, type?, wide? }]
 */
export function RepeatableFieldList({ items, fields, onChange, editing, addLabel, emptyText }) {
  const update = (index, key, value) =>
    onChange(items.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  const remove = (index) => onChange(items.filter((_, i) => i !== index));
  const add = () => onChange([...items, Object.fromEntries(fields.map((f) => [f.key, '']))]);

  return (
    <div className="oc-repeat">
      {items.length === 0 && <p className="oc-repeat__empty">{emptyText}</p>}

      {items.map((item, index) => (
        <div className="oc-repeat__row" key={index}>
          <div className="oc-repeat__fields">
            {fields.map((f) => (
              <label key={f.key} className={f.wide ? 'oc-repeat__wide' : ''}>
                <span>{f.label}</span>
                {f.wide ? (
                  <textarea
                    rows={2}
                    disabled={!editing}
                    placeholder={f.placeholder}
                    value={item[f.key] || ''}
                    onChange={(e) => update(index, f.key, e.target.value)}
                  />
                ) : (
                  <input
                    type={f.type || 'text'}
                    disabled={!editing}
                    placeholder={f.placeholder}
                    value={item[f.key] || ''}
                    onChange={(e) => update(index, f.key, e.target.value)}
                  />
                )}
              </label>
            ))}
          </div>
          {editing && (
            <button type="button" className="oc-repeat__remove" onClick={() => remove(index)} aria-label="Remove this entry">
              Remove
            </button>
          )}
        </div>
      ))}

      {editing && (
        <button type="button" className="oc-btn oc-btn--ghost oc-repeat__add" onClick={add}>
          + {addLabel}
        </button>
      )}
    </div>
  );
}
