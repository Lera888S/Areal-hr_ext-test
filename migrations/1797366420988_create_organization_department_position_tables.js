'use strict';

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE organizations (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      comment TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      deleted_at TIMESTAMPTZ,
      CONSTRAINT organizations_name_not_empty_ck CHECK (length(btrim(name)) > 0)
    );

    CREATE INDEX organizations_deleted_at_idx
      ON organizations (deleted_at);

    CREATE TABLE departments (
      id BIGSERIAL PRIMARY KEY,
      organization_id BIGINT NOT NULL,
      parent_id BIGINT,
      name VARCHAR(200) NOT NULL,
      comment TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      deleted_at TIMESTAMPTZ,
      CONSTRAINT departments_organization_fk
        FOREIGN KEY (organization_id)
        REFERENCES organizations (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT departments_id_organization_uq
        UNIQUE (id, organization_id),
      CONSTRAINT departments_parent_same_org_fk
        FOREIGN KEY (parent_id, organization_id)
        REFERENCES departments (id, organization_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
      CONSTRAINT departments_not_own_parent_ck
        CHECK (parent_id IS NULL OR parent_id <> id),
      CONSTRAINT departments_name_not_empty_ck
        CHECK (length(btrim(name)) > 0)
    );

    CREATE INDEX departments_organization_id_idx
      ON departments (organization_id);

    CREATE INDEX departments_parent_id_idx
      ON departments (parent_id);

    CREATE INDEX departments_deleted_at_idx
      ON departments (deleted_at);

    CREATE TABLE positions (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      deleted_at TIMESTAMPTZ,
      CONSTRAINT positions_name_not_empty_ck CHECK (length(btrim(name)) > 0),
      CONSTRAINT positions_name_uq UNIQUE (name)
    );

    CREATE INDEX positions_deleted_at_idx
      ON positions (deleted_at);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS positions;
    DROP TABLE IF EXISTS departments;
    DROP TABLE IF EXISTS organizations;
  `);
};
