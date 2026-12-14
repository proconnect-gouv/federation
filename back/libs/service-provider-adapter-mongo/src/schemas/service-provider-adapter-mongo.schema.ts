import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

@Schema({ strict: true, collection: "client" })
export class ServiceProvider extends Document {
  @Prop({ type: String })
  name: string;

  @Prop({ type: Boolean })
  active: boolean;

  // Note that this will create the index if not present
  @Prop({ type: String, unique: true, index: true })
  key: string;

  @Prop({ type: String })
  client_id: string;

  @Prop({ type: String })
  client_secret: string;

  @Prop({ type: String })
  previous_client_secret?: string;

  @Prop({ type: Date })
  previous_client_secret_expires_at?: Date;

  @Prop({ type: [String] })
  scopes: string[];

  @Prop({ type: [String] })
  redirect_uris: string[];

  @Prop({ type: [String] })
  post_logout_redirect_uris: string[];

  @Prop({ type: String })
  id_token_signed_response_alg: string;

  @Prop({ type: String })
  userinfo_signed_response_alg: string;

  @Prop({ type: String })
  type: string;

  @Prop({ type: [String] })
  grant_types?: string[];

  @Prop({ type: String })
  introspection_signed_response_alg?: string;

  @Prop({ type: [String] })
  response_types?: string[];

  @Prop({ type: Boolean })
  isXdaEnabled: boolean;
}

export const ServiceProviderSchema =
  SchemaFactory.createForClass(ServiceProvider);
