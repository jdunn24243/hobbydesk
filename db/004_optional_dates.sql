-- Allows cards with unknown dates, so people can import records that never
-- tracked them. The app's own forms still require dates for new entries.
--   * purchase_date may be empty.
--   * A sold card may have no sell date (a sell date still needs a sale).
-- The "sell date not before purchase date" check is unchanged; it passes when
-- either date is empty.

alter table cards
  alter column purchase_date drop not null,
  drop constraint sale_and_sell_date_together,
  add constraint sell_date_requires_sale check (sell_date is null or sale is not null);
