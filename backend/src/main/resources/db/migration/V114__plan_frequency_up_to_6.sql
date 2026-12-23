-- RN-PLA-02: weekly frequency from 1x to 6x (Monday to Saturday), or null for free.
-- Revert (manual, fails if a plan already uses 4x to 6x): alter table plan drop constraint plan_weekly_frequency_check, add constraint plan_weekly_frequency_check check (weekly_frequency in (1, 2, 3));
alter table plan drop constraint plan_weekly_frequency_check, add constraint plan_weekly_frequency_check check (weekly_frequency between 1 and 6);
