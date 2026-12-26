import { randomUuid } from '../../lib/randomUuid';
import { useAuthStore } from '../auth/store';
import type { BcfTopic } from './api';

export function signedInAuthor(): string {
  const { user } = useAuthStore.getState();
  const author = user?.email || user?.name;
  if (!author) throw new Error('Your account has no email or name to sign this change with.');
  return author;
}

export function newTopic(author: string, now: string): BcfTopic {
  return {
    guid: randomUuid(),
    serverAssignedId: null,
    topicType: '',
    topicStatus: '',
    referenceLinks: [],
    title: '',
    priority: null,
    index: null,
    labels: [],
    creationDate: now,
    creationAuthor: author,
    modifiedDate: null,
    modifiedAuthor: null,
    dueDate: null,
    assignedTo: null,
    stage: null,
    description: null,
    externalBimSnippet: null,
    externalDocuments: [],
    documents: [],
    relatedTopics: [],
    files: [],
    comments: [],
    viewpoints: [],
  };
}
