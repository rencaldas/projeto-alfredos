-- O Tutor entra na lista de bots só para o dono poder liberá-lo em bot_access, como faz com o Sentinela.
-- Ele não publica mensagens: os jogos rodam no app e o progresso fica no aparelho de quem joga.
-- set_member_bots(), my_bot_access() e member_view() já tratam qualquer bot da lista, então não mudam.
alter type public.bot_name add value if not exists 'tutor';
