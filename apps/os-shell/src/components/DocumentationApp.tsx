import { useEffect, useMemo, useState } from "react";
import {
  defaultDocumentationSectionId,
  documentationSections,
  searchDocumentation,
  type DocumentationBlock,
  type DocumentationSection
} from "../services/documentation-content";
import { CommandIcon } from "./icons";

export function DocumentationApp() {
  const [query, setQuery] = useState("");
  const [activeSectionId, setActiveSectionId] = useState(defaultDocumentationSectionId);
  const visibleSections = useMemo(() => searchDocumentation(query), [query]);
  const activeSection = documentationSections.find((section) => section.id === activeSectionId) ?? documentationSections[0];

  useEffect(() => {
    if (!visibleSections.length) return;
    if (!visibleSections.some((section) => section.id === activeSectionId)) {
      setActiveSectionId(visibleSections[0].id);
    }
  }, [activeSectionId, visibleSections]);

  return (
    <div className="documentation-app" data-testid="documentation-app">
      <aside className="documentation-sidebar">
        <div className="documentation-search">
          <CommandIcon name="search" />
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Search documentation"
            aria-label="Search documentation"
            data-testid="documentation-search-input"
          />
        </div>
        <nav aria-label="Documentation sections">
          {visibleSections.map((section) => (
            <button
              type="button"
              key={section.id}
              className={section.id === activeSection.id ? "is-active" : ""}
              onClick={() => setActiveSectionId(section.id)}
              data-testid={`documentation-section-${section.id}`}
            >
              <strong>{section.title}</strong>
              <span>{section.summary}</span>
            </button>
          ))}
          {visibleSections.length ? null : <p className="empty-state">No matching documentation.</p>}
        </nav>
      </aside>

      <article className="documentation-article">
        <header>
          <p className="documentation-kicker">WinNow developer docs</p>
          <h2 data-testid="documentation-article-title">{activeSection.title}</h2>
          <p>{activeSection.summary}</p>
        </header>
        <div className="documentation-blocks">
          {activeSection.blocks.map((block, index) => (
            <DocumentationBlockView block={block} section={activeSection} index={index} key={`${activeSection.id}-${index}`} />
          ))}
        </div>
      </article>
    </div>
  );
}

function DocumentationBlockView({ block, section, index }: { block: DocumentationBlock; section: DocumentationSection; index: number }) {
  if (block.kind === "heading") {
    return <h3 className="documentation-subheading">{block.text}</h3>;
  }
  if (block.kind === "paragraph") {
    return <p className="documentation-paragraph">{block.text}</p>;
  }
  if (block.kind === "list") {
    return (
      <ul className="documentation-list">
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.kind === "code") {
    return (
      <pre className="documentation-code" data-testid={`documentation-code-${section.id}-${index}`}>
        <code>{block.code}</code>
      </pre>
    );
  }
  return (
    <div className="documentation-table-wrap">
      <table className="documentation-table">
        <thead>
          <tr>
            {block.columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => (
            <tr key={row.join("|")}>
              {row.map((cell, cellIndex) => (
                <td key={`${cellIndex}-${cell}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
