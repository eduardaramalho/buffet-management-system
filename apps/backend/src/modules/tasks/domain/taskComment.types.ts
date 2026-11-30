// ADR 0017: comentários de uma tarefa. Mesmo limite no schema Zod e no formulário do frontend.
export const TASK_COMMENT_MAX_LENGTH = 2000;

export type TaskCommentRecord = {
  id: string;
  taskId: string;
  authorId: string;
  // Desnormalizado só para a resposta: o quadro mostra quem escreveu sem uma segunda requisição.
  authorName: string;
  body: string;
  createdAt: Date;
};

export type CreateTaskCommentInput = {
  taskId: string;
  authorId: string;
  body: string;
};

export interface TaskCommentRepository {
  // Mais antigos primeiro, sem os registros excluídos (soft delete).
  listByTask(taskId: string): Promise<TaskCommentRecord[]>;
  create(input: CreateTaskCommentInput): Promise<TaskCommentRecord>;
}
