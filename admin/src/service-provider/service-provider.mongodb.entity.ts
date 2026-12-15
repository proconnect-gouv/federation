import { ObjectId } from "mongodb";
import {
  Column,
  Entity,
  ObjectIdColumn,
  PrimaryGeneratedColumn,
} from "typeorm";

@Entity("client")
export class ServiceProviderFromDb {
  @ObjectIdColumn()
  _id: ObjectId;

  @Column()
  name: string;

  @Column()
  active: boolean;

  @Column()
  type: string;

  @Column({ name: "redirect_uris" })
  // tslint:disable-next-line: variable-name
  redirect_uris: string[];

  @Column({ name: "post_logout_redirect_uris" })
  // tslint:disable-next-line: variable-name
  post_logout_redirect_uris: string[];

  @Column({ name: "secretCreatedAt" })
  secretCreatedAt: Date;

  @Column({ name: "createdAt" })
  createdAt: Date;

  @Column({ name: "updatedAt" })
  updatedAt?: Date;

  @Column({ name: "updatedBy" })
  updatedBy: string;

  @PrimaryGeneratedColumn("uuid")
  @Column({ name: "key" })
  key: string;

  @Column({ name: "client_secret" })
  // tslint:disable-next-line: variable-name
  client_secret: string;

  @Column({ name: "previous_client_secret" })
  // tslint:disable-next-line: variable-name
  previous_client_secret?: string | null;

  @Column({ name: "previous_client_secret_expires_at" })
  // tslint:disable-next-line: variable-name
  previous_client_secret_expires_at?: Date | null;

  @Column({ name: "secretUpdatedAt" })
  secretUpdatedAt?: Date;

  @Column({ name: "secretUpdatedBy" })
  secretUpdatedBy?: string;

  @Column({ name: "scopes" })
  scopes: string[];

  @Column()
  // oidc defined variable name
  // tslint:disable-next-line: variable-name
  userinfo_signed_response_alg?: string;

  @Column()
  // oidc defined variable name
  // tslint:disable-next-line: variable-name
  id_token_signed_response_alg?: string;

  @Column()
  // tslint:disable-next-line: variable-name
  introspection_signed_response_alg?: string | null;

  @Column()
  // tslint:disable-next-line: variable-name
  response_types?: string[] | null;

  @Column()
  // tslint:disable-next-line: variable-name
  grant_types?: string[] | null;

  @Column()
  collaborators: string[];

  @Column()
  isXdaEnabled: boolean;
}
