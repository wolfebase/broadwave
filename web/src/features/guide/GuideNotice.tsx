import { navigate } from "../../app/router";
import { guideNoticeMessages } from "../../i18n/messages/guideNotice.ts";
import { bind } from "../../i18n/runtime.ts";
import { categoryLabel } from "../../lib/guide";
import { SearchIcon } from "../../ui/icons";
import { Empty } from "../../ui/primitives";
import type { GuideFilter as Filter } from "./prefs";

const t = bind(guideNoticeMessages);

type Props = {
  noListings: boolean;
  antenna: boolean;
  empty: boolean;
  filter: Filter;
  query: string;
  onClear: () => void;
};

export default function GuideNotice({ noListings, antenna, empty, ...match }: Props) {
  return (
    <>
      {noListings ? <NoListings antenna={antenna} /> : null}
      {empty ? <NoMatch {...match} /> : null}
    </>
  );
}

const filterWords: Record<Filter, () => string> = {
  all: () => t("guideUi.nothingHint"),
  favorites: () => t("guideUi.noFavorites"),
  recording: () => t("guideUi.noRecording"),
  sports: () => t("guideUi.noCategory", { category: categoryLabel.sports }),
  news: () => t("guideUi.noCategory", { category: categoryLabel.news }),
  movies: () => t("guideUi.noCategory", { category: categoryLabel.movies }),
  kids: () => t("guideUi.noCategory", { category: categoryLabel.kids }),
  series: () => t("guideUi.noCategory", { category: categoryLabel.series }),
  other: () => t("guideUi.nothingHint"),
};

/** No channel has a listing. Channels still play; the guide needs a listings source. */
function NoListings({ antenna }: { antenna: boolean }) {
  return (
    <div className="banner-update guide-nolistings" role="status">
      <p>
        <strong>{t("guideUi.noListingsTitle")}</strong> {antenna ? t("guideUi.noListingsAntenna") : t("guideUi.noListingsHint")}
      </p>
      <button type="button" className="btn small" onClick={() => navigate("/settings/guide")}>
        {t("guideUi.guideSettings")}
      </button>
    </div>
  );
}

/** A filter or search with no rows says why and offers the way back. */
function NoMatch({ filter, query, onClear }: { filter: Filter; query: string; onClear: () => void }) {
  const q = query.trim();
  return (
    <div className="guide-empty" role="status">
      <Empty
        title={q ? t("guideUi.noMatchQuery", { query: q }) : t("guideUi.nothingMatches")}
        action={
          <div className="guide-empty-actions">
            <button type="button" className="btn primary" onClick={onClear}>
              {t("guideUi.clear")}
            </button>
            {q.length >= 2 ? (
              <button type="button" className="btn" onClick={() => navigate(`/search?q=${encodeURIComponent(q)}`)}>
                <SearchIcon /> {t("guideUi.searchEverything")}
              </button>
            ) : null}
          </div>
        }
      >
        {q ? t("guideUi.queryHint") : filterWords[filter]()}
      </Empty>
    </div>
  );
}
