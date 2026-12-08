UPDATE public.portfolio_content AS portfolio
SET content = jsonb_set(
  portfolio.content,
  '{customSections}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN section.value->>'id' = 'contact-profiles' THEN jsonb_set(
          section.value,
          '{entries}',
          COALESCE(
            (
              SELECT jsonb_agg(
                CASE
                  WHEN entry.value->>'id' = 'instagram-profile'
                    OR lower(entry.value->>'title') = 'instagram'
                  THEN entry.value || jsonb_build_object(
                    'description', '@snehasishxofficial',
                    'link', 'https://www.instagram.com/snehasishxofficial/'
                  )
                  ELSE entry.value
                END
                ORDER BY entry.ordinality
              )
              FROM jsonb_array_elements(section.value->'entries')
                WITH ORDINALITY AS entry(value, ordinality)
            ),
            '[]'::jsonb
          ),
          true
        )
        ELSE section.value
      END
      ORDER BY section.ordinality
    )
    FROM jsonb_array_elements(portfolio.content->'customSections')
      WITH ORDINALITY AS section(value, ordinality)
  ),
  true
)
WHERE portfolio.id = 'published'
  AND jsonb_typeof(portfolio.content->'customSections') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(portfolio.content->'customSections') AS section(value)
    WHERE section.value->>'id' = 'contact-profiles'
  );
