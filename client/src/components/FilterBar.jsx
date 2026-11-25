import './FilterBar.css';

/**
 * Generic faceted filter row.
 * groups: [{ key, label, options: [{value,label}], multiple? }]
 * value:  { [key]: string | string[] }
 */
export function FilterBar({ groups, value, onChange, onReset, children }) {
  const activeCount = groups.reduce(
    (n, g) => n + (Array.isArray(value[g.key]) ? value[g.key].length : value[g.key] ? 1 : 0),
    0
  );

  const toggle = (group, option) => {
    if (group.multiple) {
      const current = value[group.key] || [];
      const next = current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option];
      onChange({ ...value, [group.key]: next });
    } else {
      onChange({ ...value, [group.key]: value[group.key] === option ? '' : option });
    }
  };

  const isOn = (group, option) =>
    group.multiple ? (value[group.key] || []).includes(option) : value[group.key] === option;

  return (
    <div className="oc-filters">
      {children}
      {groups.map((group) =>
        group.options.length ? (
          <fieldset key={group.key} className="oc-filters__group">
            <legend>{group.label}</legend>
            <div className="oc-filters__chips">
              {group.options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={isOn(group, o.value)}
                  className={`oc-chip${isOn(group, o.value) ? ' oc-chip--on' : ''}`}
                  onClick={() => toggle(group, o.value)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null
      )}
      {activeCount > 0 && (
        <button type="button" className="oc-filters__reset" onClick={onReset}>
          Clear {activeCount} filter{activeCount > 1 ? 's' : ''}
        </button>
      )}
    </div>
  );
}
