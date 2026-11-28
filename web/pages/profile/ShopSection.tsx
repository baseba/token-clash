import { createMemo, createSignal, For } from 'solid-js';
import { Glyph } from '../../components/Glyph.tsx';
import { SearchField } from '../../components/SearchField.tsx';
import { tokensM } from '../../lib/format.ts';
import { useProfileShop } from './profile.ts';
import { ShopCard, TrainerTile } from './ShopCards.tsx';
import { isFamily, ledgerText, OWNERSHIP, RARITY_OPTIONS, SHOP_PAGE, SHOP_TABS, shopListing, TRAINER_CATEGORIES, TRAINER_GENDERS, type Ownership, type ShopFilters, type ShopKind } from './shop.ts';

function ShopBalance() {
  const profile = useProfileShop();
  const shop = () => profile.context().shop;
  return (
    <div class="shop-balance">
      <span class="shop-coins" tabindex="0" data-tip={ledgerText(shop())} data-tip-note="Crece cuando subes tu save o reciclas repetidos.">
        <Glyph name="coin" />
        {` ${tokensM(shop().balance)}`}
      </span>
      <a class="btn sm ghost" href="/reciclaje" data-link="" data-tip="Tritura tus Pokémon repetidos para ganar tokens">
        <Glyph name="recycle" />
        <span class="recycle-link-label"> Reciclar</span>
      </a>
    </div>
  );
}

function FilterSelect(props: { label: string; class?: string; options: [value: string, text: string][]; onChange: (value: string) => void }) {
  return (
    <select class={props.class} aria-label={props.label} onChange={(event) => props.onChange(event.currentTarget.value)}>
      <For each={props.options}>{([value, text]) => <option value={value}>{text}</option>}</For>
    </select>
  );
}

export function ShopSection() {
  const profile = useProfileShop();
  const [filters, setFilters] = createSignal<ShopFilters>({ kind: 'ball', ownership: '', rarity: '', query: '', group: '', gender: '' });
  const [limit, setLimit] = createSignal(SHOP_PAGE);
  const filterBy = (change: Partial<ShopFilters>) => {
    setFilters((current) => ({ ...current, ...change }));
    setLimit(SHOP_PAGE);
  };
  const listing = createMemo(() => shopListing(profile.context(), filters()));
  const trainers = () => filters().kind === 'trainer';
  const shown = createMemo(() => (trainers() ? listing().entries.slice(0, limit()) : listing().entries));
  const hidden = () => listing().entries.length - shown().length;
  return (
    <section class="card shop-section">
      <div class="shop-title">
        <h2>
          <Glyph name="shop" /> Tienda
        </h2>
        <ShopBalance />
      </div>
      <div class="segmented shop-tabs" role="group" aria-label="Categoría">
        <For each={SHOP_TABS}>
          {([value, text]) => (
            <button type="button" class="seg-item" aria-pressed={value === filters().kind ? 'true' : 'false'} onClick={() => filterBy({ kind: value as ShopKind })}>
              {text}
            </button>
          )}
        </For>
      </div>
      <div class="shop-toolbar">
        <SearchField placeholder="Buscar" aria-label="Buscar por nombre" onInput={(event) => filterBy({ query: event.currentTarget.value.trim().toLowerCase() })} />
        <div class="pill-group" role="group" aria-label="Mostrar">
          <For each={OWNERSHIP}>
            {([value, text], i) => (
              <button type="button" class="pill" aria-pressed={value === filters().ownership ? 'true' : 'false'} onClick={() => filterBy({ ownership: value as Ownership })}>
                {text}
                <small class="pill-count">{String(listing().counts[i()])}</small>
              </button>
            )}
          </For>
        </div>
        <FilterSelect class="rarity-select" label="Filtrar por rareza" options={[['', 'Todas las rarezas'], ...RARITY_OPTIONS]} onChange={(rarity) => filterBy({ rarity })} />
        <div class="row trainer-filters" hidden={!trainers()}>
          <FilterSelect label="Filtrar por categoría" options={TRAINER_CATEGORIES} onChange={(group) => filterBy({ group })} />
          <FilterSelect label="Filtrar por género" options={TRAINER_GENDERS} onChange={(gender) => filterBy({ gender })} />
        </div>
      </div>
      <div class={trainers() ? 'trainer-tiles' : 'shop-grid'}>
        <For each={shown()} fallback={<p class="muted">No hay nada con ese filtro.</p>}>
          {(entry) => (isFamily(entry) ? <TrainerTile family={entry} gender={filters().gender} /> : <ShopCard item={entry} />)}
        </For>
      </div>
      <button class="btn ghost shop-more" type="button" hidden={hidden() <= 0} onClick={() => setLimit(shown().length + SHOP_PAGE)}>
        {`Ver más (${hidden()})`}
      </button>
    </section>
  );
}
