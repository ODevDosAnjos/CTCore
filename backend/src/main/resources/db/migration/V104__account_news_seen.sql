-- RF-AJU-04: date of the newest release note the account has seen; the dot on the avatar is derived from it.
alter table account add column news_seen_until date;
