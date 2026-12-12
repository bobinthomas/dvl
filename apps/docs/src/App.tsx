import * as React from "react";
import { registry } from "./registry.js";
import { useInjectedStyles } from "./useInjectedStyles.js";
import { ComponentDoc } from "./components/ComponentDoc.js";
import { getQueryParam, setQueryParam } from "./queryState.js";

export function App() {
  useInjectedStyles(registry);
  const [selectedId, setSelectedId] = React.useState(() => getQueryParam("id") ?? undefined);
  const effectiveSelectedId = selectedId ?? registry[0]?.spec.id;
  const entry = registry.find((e) => e.spec.id === effectiveSelectedId);

  function selectComponent(id: string) {
    setSelectedId(id);
    setQueryParam("id", id);
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar__brand">
          Design System
          <small>Component specs</small>
        </div>
        <hr className="sidebar__divider" />
        <ul className="nav-list">
          {registry.map(({ spec }) => (
            <li key={spec.id}>
              <button
                type="button"
                className="nav-item"
                aria-current={spec.id === effectiveSelectedId}
                onClick={() => selectComponent(spec.id)}
              >
                {spec.name}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <main className="main">
        {entry ? (
          <ComponentDoc entry={entry} />
        ) : (
          <p className="lede">
            No components have been built yet. Run <code>build</code> to generate one.
          </p>
        )}
      </main>
    </div>
  );
}
