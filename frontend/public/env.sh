#!/bin/sh
# line endings must be \n, not \r\n

echo "window._env_ = {" > /usr/share/nginx/html/env-config.js
for var in $(env | grep REACT_APP_); do
  key=$(echo $var | cut -d '=' -f 1)
  value=$(echo $var | cut -d '=' -f 2-)
  echo "  $key: \"$value\"," >> /usr/share/nginx/html/env-config.js
done
echo "};" >> /usr/share/nginx/html/env-config.js

# Trusted runtime origin for public metadata/sitemaps. Reject credentials, paths and config injection.
site_api="${PUBLIC_SITE_API_URL:-$REACT_APP_BACKEND_URL}"
site_api=$(printf '%s' "$site_api" | sed 's:/*$::')
if printf '%s' "$site_api" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$'; then
  printf 'set $public_site_api "%s";\n' "$site_api" > /etc/nginx/site-public.runtime
else
  printf 'set $public_site_api "";\n' > /etc/nginx/site-public.runtime
fi

exec "$@"
