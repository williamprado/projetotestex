import { QueryInterface } from "sequelize";

// Tabelas PJSIP Realtime do Asterisk 20 (no mesmo banco atendzappy / pgvector).
// O Asterisk lê ramais/trunks daqui (sorcery/extconfig apontam pra estas tabelas)
// e ESCREVE em ps_contacts no REGISTER. O backend (AsteriskProvisioningService)
// grava ps_endpoints/ps_auths/ps_aors/ps_registrations/ps_endpoint_id_ips quando
// a empresa salva o SIP. Schema = subconjunto funcional (requirements=warn no
// res_pgsql tolera colunas ausentes/extras).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS ps_aors (
        id                    varchar(255) PRIMARY KEY,
        contact               varchar(255),
        max_contacts          integer,
        remove_existing       varchar(5),
        qualify_frequency     integer,
        authenticate_qualify  varchar(5),
        default_expiration    integer,
        minimum_expiration    integer,
        maximum_expiration    integer,
        support_path          varchar(5)
      );

      CREATE TABLE IF NOT EXISTS ps_auths (
        id           varchar(255) PRIMARY KEY,
        auth_type    varchar(20),
        username     varchar(255),
        password     varchar(255),
        realm        varchar(255),
        md5_cred     varchar(255)
      );

      CREATE TABLE IF NOT EXISTS ps_endpoints (
        id                             varchar(255) PRIMARY KEY,
        transport                      varchar(40),
        aors                           varchar(255),
        auth                           varchar(255),
        context                        varchar(40),
        disallow                       varchar(200),
        allow                          varchar(200),
        direct_media                   varchar(5),
        webrtc                         varchar(5),
        dtls_auto_generate_cert        varchar(5),
        ice_support                    varchar(5),
        rtcp_mux                       varchar(5),
        media_encryption               varchar(20),
        media_encryption_optimistic    varchar(5),
        media_use_received_transport   varchar(5),
        rtp_symmetric                  varchar(5),
        force_rport                    varchar(5),
        rewrite_contact                varchar(5),
        from_user                      varchar(255),
        from_domain                    varchar(255),
        callerid                       varchar(255),
        outbound_auth                  varchar(255),
        use_avpf                       varchar(5),
        dtmf_mode                      varchar(20),
        trust_id_inbound               varchar(5),
        aggregate_mwi                  varchar(5)
      );

      CREATE TABLE IF NOT EXISTS ps_contacts (
        id                     varchar(255) PRIMARY KEY,
        uri                    varchar(511),
        expiration_time        bigint,
        qualify_frequency      integer,
        outbound_proxy         varchar(255),
        path                   text,
        user_agent             varchar(255),
        endpoint               varchar(255),
        reg_server             varchar(255),
        authenticate_qualify   varchar(5),
        via_addr               varchar(40),
        via_port               integer,
        call_id                varchar(255),
        prune_on_boot          varchar(5)
      );

      CREATE TABLE IF NOT EXISTS ps_registrations (
        id                           varchar(255) PRIMARY KEY,
        transport                    varchar(40),
        outbound_auth                varchar(255),
        server_uri                   varchar(255),
        client_uri                   varchar(255),
        contact_user                 varchar(255),
        retry_interval               integer,
        max_retries                  integer,
        expiration                   integer,
        auth_rejection_permanent     varchar(5),
        forbidden_retry_interval     integer,
        fatal_retry_interval         integer,
        line                         varchar(5),
        endpoint                     varchar(255)
      );

      CREATE TABLE IF NOT EXISTS ps_endpoint_id_ips (
        id            varchar(255) PRIMARY KEY,
        endpoint      varchar(255),
        "match"       varchar(80),
        srv_lookups   varchar(5),
        match_header  varchar(255)
      );

      CREATE TABLE IF NOT EXISTS ps_domain_aliases (
        id       varchar(255) PRIMARY KEY,
        domain   varchar(255)
      );
    `);
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`
      DROP TABLE IF EXISTS ps_domain_aliases;
      DROP TABLE IF EXISTS ps_endpoint_id_ips;
      DROP TABLE IF EXISTS ps_registrations;
      DROP TABLE IF EXISTS ps_contacts;
      DROP TABLE IF EXISTS ps_endpoints;
      DROP TABLE IF EXISTS ps_auths;
      DROP TABLE IF EXISTS ps_aors;
    `);
  }
};
