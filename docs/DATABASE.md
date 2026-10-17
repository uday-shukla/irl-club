# Database reference

The existing public business schema contains 27 RLS tables:

- Setup: cities, categories, permission_catalog, platform_settings, platform_owner.
- Accounts/access: profiles, user_roles, admin_permissions.
- Content/media: media, circles, moments, moment_locations, moment_images, moment_questions.
- Participation: registrations, registration_answers, saved_moments, circle_members, feedback, payments.
- Safety/consent/history: connections, user_blocks, reports, notifications, admin_activity_log, circle_member_restrictions, registration_reapplication_history.

The source contains 15 completed migrations. The protected Owner must already exist when applying the account-retention upgrade; the local fixture runners establish their own isolated Owner before that migration. This does not authorize running these files again on the configured project.

Profiles retain a stable historical UUID. `auth_user_id` is the nullable Auth link; `auth_deleted_at` marks permanent Auth deletion. The new lifecycle fields have no direct client SELECT grant. Deleted login profiles remain inactive/anonymized and cannot be restored through moderation. Registrations and other related records retain their identifiers and history.

Circle/Moment removal uses deleted_at/deleted_by/deletion_reason markers. Restoration clears only those markers, preserves original status/data, and requires Owner authorization. Circle removal does not automatically delete its linked Moments.

One registration per member/Moment and one unused reapplication allowance are enforced. Declined answers are retained privately in allowance snapshots. Important actions have separate audit rows with the actual available actor/origin information.

The hosted Auth and Storage schemas are managed by Supabase. Never manually delete `storage.objects` metadata to remove files. Keep private data exports out of the repository. Permanent launch cleanup must target a reviewed inventory and preserve the Owner, setup rows, deployed functions and policies.
