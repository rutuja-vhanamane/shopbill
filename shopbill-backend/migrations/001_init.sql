-- ShopBill initial schema.
-- Multi-tenant: every business row belongs to a shop (shop_id), and every query filters by it.
-- Money is numeric(12,2), quantities numeric(12,3) - never floating point columns.

CREATE TABLE shops (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  address          text        NOT NULL DEFAULT '',
  state            text        NOT NULL DEFAULT '',
  gstin            text        NOT NULL DEFAULT '',
  upi_id           text        NOT NULL DEFAULT '',
  phone            text        NOT NULL DEFAULT '',
  onboarded        boolean     NOT NULL DEFAULT false,
  -- last invoice number issued; incremented inside the invoice transaction (gap-free numbering)
  invoice_counter  integer     NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id        uuid        NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name           text        NOT NULL,
  email          text        NOT NULL,
  password_hash  text        NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
CREATE INDEX users_shop_idx ON users (shop_id);

CREATE TABLE products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id     uuid          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name        text          NOT NULL,
  hsn         text          NOT NULL,
  price       numeric(12,2) NOT NULL CHECK (price > 0),          -- selling price excluding GST
  gst_rate    smallint      NOT NULL CHECK (gst_rate IN (0, 5, 12, 18, 28)),
  stock       numeric(12,3) NOT NULL DEFAULT 0 CHECK (stock >= 0), -- DB guarantees stock never goes negative
  unit        text          NOT NULL CHECK (unit IN ('pcs', 'kg', 'litre', 'packet')),
  min_stock   numeric(12,3) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  deleted_at  timestamptz,                                        -- soft delete keeps old invoices intact
  created_at  timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX products_shop_idx ON products (shop_id) WHERE deleted_at IS NULL;

CREATE TABLE customers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id     uuid        NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name        text        NOT NULL,
  phone       text        NOT NULL DEFAULT '',
  gstin       text        NOT NULL DEFAULT '',
  state       text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_shop_idx ON customers (shop_id);

CREATE TABLE invoices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id         uuid          NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  invoice_no      text          NOT NULL,
  issued_at       timestamptz   NOT NULL DEFAULT now(),
  customer_id     uuid          REFERENCES customers(id) ON DELETE SET NULL,
  -- customer details are copied onto the invoice so it never changes after being issued
  customer_name   text          NOT NULL,
  customer_phone  text          NOT NULL DEFAULT '',
  customer_gstin  text          NOT NULL DEFAULT '',
  customer_state  text          NOT NULL,
  gross_amount    numeric(12,2) NOT NULL,
  discount        numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  taxable         numeric(12,2) NOT NULL,
  cgst            numeric(12,2) NOT NULL DEFAULT 0,
  sgst            numeric(12,2) NOT NULL DEFAULT 0,
  igst            numeric(12,2) NOT NULL DEFAULT 0,
  round_off       numeric(12,2) NOT NULL DEFAULT 0,
  total           numeric(12,2) NOT NULL CHECK (total >= 0),
  is_inter_state  boolean       NOT NULL,
  payment_status  text          NOT NULL CHECK (payment_status IN ('paid', 'unpaid')),
  payment_method  text          CHECK (payment_method IN ('cash', 'upi', 'credit')),
  paid_at         timestamptz,
  created_at      timestamptz   NOT NULL DEFAULT now(),
  UNIQUE (shop_id, invoice_no)
);
CREATE INDEX invoices_shop_date_idx   ON invoices (shop_id, issued_at DESC);
CREATE INDEX invoices_shop_status_idx ON invoices (shop_id, payment_status);
CREATE INDEX invoices_customer_idx    ON invoices (customer_id);

CREATE TABLE invoice_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id  uuid          NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id  uuid          REFERENCES products(id) ON DELETE SET NULL,
  position    integer       NOT NULL,
  -- product details are snapshotted so later price/name edits do not alter old invoices
  name        text          NOT NULL,
  hsn         text          NOT NULL,
  quantity    numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit        text          NOT NULL,
  price       numeric(12,2) NOT NULL,
  gst_rate    smallint      NOT NULL,
  taxable     numeric(12,2) NOT NULL,
  cgst        numeric(12,2) NOT NULL DEFAULT 0,
  sgst        numeric(12,2) NOT NULL DEFAULT 0,
  igst        numeric(12,2) NOT NULL DEFAULT 0,
  total       numeric(12,2) NOT NULL
);
CREATE INDEX invoice_items_invoice_idx ON invoice_items (invoice_id);
