-- Issue 911 (RN-COM-05): o comunicado não tem imagem. Os arquivos guardados saem pelo AnnouncementImageCleanupJob.
alter table announcement drop column image_name;
