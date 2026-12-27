package br.com.ctcore.db;

import java.util.TreeSet;
import org.springframework.jdbc.core.JdbcTemplate;

/** Every permission of the database, of every role, to compare two databases or two moments (issue 1195). */
public final class Privileges {
    private Privileges() {}

    /** Tables, views, sequences, columns, functions, default privileges and the schema itself. {@code ctcore_seed_state} is not from the migrations. */
    public static TreeSet<String> snapshot(JdbcTemplate jdbc) {
        return new TreeSet<>(jdbc.queryForList("""
                with acl(what, items) as (
                    select 'relation ' || relname, coalesce(relacl, acldefault(case relkind when 'S' then 's'::"char" else 'r'::"char" end, relowner))
                    from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'S') and relname <> 'ctcore_seed_state'
                    union all
                    select 'column ' || c.relname || '.' || a.attname, a.attacl from pg_attribute a join pg_class c on c.oid = a.attrelid
                    where c.relnamespace = 'public'::regnamespace and a.attacl is not null and not a.attisdropped
                    union all
                    select 'function ' || oid::regprocedure::text, coalesce(proacl, acldefault('f'::"char", proowner))
                    from pg_proc where pronamespace = 'public'::regnamespace
                    union all
                    select 'default ' || defaclobjtype::text || ' by ' || pg_get_userbyid(defaclrole), defaclacl from pg_default_acl
                    union all
                    select 'schema ' || nspname, nspacl from pg_namespace where nspname = 'public'
                )
                select what || ': ' || case grantee when 0 then 'PUBLIC' else pg_get_userbyid(grantee) end || ' ' || privilege_type
                       || case when is_grantable then ' with grant option' else '' end
                from acl cross join lateral aclexplode(items)
                """, String.class));
    }
}
