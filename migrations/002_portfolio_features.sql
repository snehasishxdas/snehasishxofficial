CREATE TABLE IF NOT EXISTS public.portfolio_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('contact', 'connect', 'idea')),
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'replied')),
  created_at timestamptz NOT NULL DEFAULT now(),
  replied_at timestamptz
);

CREATE INDEX IF NOT EXISTS portfolio_messages_created_at_idx
  ON public.portfolio_messages (created_at DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS portfolio_certificates_title_unique_idx
  ON public.portfolio_certificates (lower(btrim(title)));

DO $portfolio_seed$
DECLARE
  contact_section jsonb := jsonb_build_object(
    'id', 'contact-profiles',
    'title', 'Contact & Profiles',
    'description', 'Ways to reach me and find my work online.',
    'entries', jsonb_build_array(
      jsonb_build_object('id', 'kolkata-location', 'title', 'Location', 'description', 'Kolkata, West Bengal, India', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'phone-contact', 'title', 'Phone', 'description', '+91 7439115647', 'link', 'tel:+917439115647', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'email-contact', 'title', 'Email', 'description', 'snehasishxofficial@gmail.com', 'link', 'mailto:snehasishxofficial@gmail.com', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'linkedin-profile', 'title', 'LinkedIn', 'description', 'linkedin.com/in/snehasishxofficial', 'link', 'https://www.linkedin.com/in/snehasishxofficial/', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'github-profile', 'title', 'GitHub', 'description', 'github.com/snehasishxdas', 'link', 'https://github.com/snehasishxdas', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'instagram-profile', 'title', 'Instagram', 'description', '@snehasishxofficial', 'link', 'https://www.instagram.com/snehasishxofficial/', 'fields', '[]'::jsonb)
    )
  );
  competition_section jsonb := jsonb_build_object(
    'id', 'competitions',
    'title', 'Competitions',
    'description', 'Hackathons, challenges, and other competitions.',
    'entries', jsonb_build_array(
      jsonb_build_object('id', 'convolve-4', 'title', 'Convolve 4.0', 'description', 'Pan-IIT AI/ML Hackathon · IIT Guwahati · January 2026', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'great-migration', 'title', 'The Great Migration: Ice Breaker 5', 'description', 'Unstop · March 2026', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'open-odyssey', 'title', 'Open Odyssey 1.0', 'description', 'United Latino Students Association · October 2024', 'link', '', 'fields', '[]'::jsonb)
    )
  );
  activities_section jsonb := jsonb_build_object(
    'id', 'activities',
    'title', 'Community & Activities',
    'description', 'Leadership, volunteering, and community contributions.',
    'entries', jsonb_build_array(
      jsonb_build_object('id', 'aurora-fest', 'title', 'Volunteer · Aurora 5-Day Fest', 'description', 'IETE Cell, Godrej Genesis.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'ecstasia-fest', 'title', 'Art & Craft Team Volunteer · Ecstasia', 'description', 'Annual Cultural Fest, IEM Newtown.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'diversion-hackathon', 'title', 'Hackathon Volunteer · Diversion', 'description', 'ACM Student Chapter, IEM Salt Lake.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'gdg-member', 'title', 'Active Member · Google Developer Groups', 'description', 'Participating in the developer community.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'ieee-mtts', 'title', 'IEEE-MTTS Contributor', 'description', 'Recognized as the Highest Referral Contributor for “Wired of Words.”', 'link', '', 'fields', '[]'::jsonb)
    )
  );
  certification_section jsonb := jsonb_build_object(
    'id', 'key-certifications',
    'title', 'Key Certifications',
    'description', 'Selected professional certificates, badges, and learning programs.',
    'entries', jsonb_build_array(
      jsonb_build_object('id', 'google-cybersecurity-professional', 'title', 'Google Cybersecurity Professional', 'description', 'Professional cybersecurity learning program.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'ibm-cybersecurity', 'title', 'IBM Cybersecurity', 'description', 'Cybersecurity certificate program.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'university-london-fundamentals', 'title', 'University of London Fundamentals of Cybersecurity', 'description', 'Cybersecurity fundamentals.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'google-generative-ai', 'title', 'Google Generative AI', 'description', 'Generative AI learning program.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'python-for-everybody', 'title', 'Python for Everybody · University of Michigan', 'description', 'Python programming specialization.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'metrics-in-motion', 'title', 'Google Cloud Arcade · Metrics in Motion', 'description', 'Badge earned in March 2026.', 'link', '', 'fields', '[]'::jsonb),
      jsonb_build_object('id', 'looker-lookml-labs', 'title', 'Advanced Looker and LookML labs', 'description', 'Advanced Google Cloud data analytics labs completed.', 'link', '', 'fields', '[]'::jsonb)
    )
  );
BEGIN
  UPDATE public.portfolio_content
  SET content = jsonb_set(
    content,
    '{customSections}',
    COALESCE(content->'customSections', '[]'::jsonb)
      || jsonb_build_array(contact_section, competition_section, activities_section, certification_section),
    true
  )
  WHERE id = 'published'
    AND NOT (content ? 'customSections');

  UPDATE public.portfolio_content
  SET content = jsonb_set(
    content,
    '{customSections}',
    content->'customSections'
      || CASE WHEN content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'contact-profiles')) THEN '[]'::jsonb ELSE jsonb_build_array(contact_section) END
      || CASE WHEN content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'competitions')) THEN '[]'::jsonb ELSE jsonb_build_array(competition_section) END
      || CASE WHEN content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'activities')) THEN '[]'::jsonb ELSE jsonb_build_array(activities_section) END
      || CASE WHEN content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'key-certifications')) THEN '[]'::jsonb ELSE jsonb_build_array(certification_section) END,
    true
  )
  WHERE id = 'published'
    AND content ? 'customSections'
    AND jsonb_typeof(content->'customSections') = 'array'
    AND NOT (
      content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'contact-profiles'))
      AND content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'competitions'))
      AND content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'activities'))
      AND content->'customSections' @> jsonb_build_array(jsonb_build_object('id', 'key-certifications'))
    );

  UPDATE public.portfolio_content
  SET content = jsonb_set(
    content,
    '{leadership}',
    COALESCE((
      SELECT jsonb_agg(
        CASE
          WHEN item->>'title' = 'Smart Makers Festival (SMF) – Coordinator' THEN jsonb_build_object(
            'category', 'Public Relations',
            'title', 'PR Team Coordinator — Smart Makers Festival (IEM Salt Lake)',
            'description', 'Managed public relations and outreach for the festival.'
          )
          ELSE item
        END ORDER BY position
      )
      FROM jsonb_array_elements(content->'leadership') WITH ORDINALITY AS entries(item, position)
    ), '[]'::jsonb),
    true
  )
  WHERE id = 'published'
    AND jsonb_typeof(content->'leadership') = 'array';
END
$portfolio_seed$;
