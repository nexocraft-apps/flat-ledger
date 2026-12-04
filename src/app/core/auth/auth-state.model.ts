import { User as FirebaseUser } from 'firebase/auth';
import { Treasurer } from '../../models/treasurer.model';

export interface AuthState {
  firebaseUser: FirebaseUser | null;
  treasurer: Treasurer | null;
  loading: boolean;
  error: Error | null;
}
